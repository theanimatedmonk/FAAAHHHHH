"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
figma.showUI(__html__, { width: 240, height: 280 });
console.log("[CanvasSound] Plugin started");
const SOUND_COOLDOWN_MS = 700;
let lastSoundAt = 0;
let isUiReady = false;
let queuedSound = null;
let previousWasDetach = false;
function isSceneNode(node) {
    return !("removed" in node);
}
function hasLayoutMode(node) {
    return "layoutMode" in node;
}
function shouldThrottleSound() {
    const now = Date.now();
    if (now - lastSoundAt < SOUND_COOLDOWN_MS) {
        return true;
    }
    lastSoundAt = now;
    return false;
}
function emitSound(sound) {
    if (shouldThrottleSound()) {
        console.log("[CanvasSound] Sound throttled:", sound);
        return;
    }
    if (!isUiReady) {
        queuedSound = sound;
        console.log("[CanvasSound] UI not ready, queued sound:", sound);
        return;
    }
    console.log("[CanvasSound] Sending sound to UI:", sound);
    figma.ui.postMessage({ type: "play-sound", sound });
}
function processDocumentChanges(event) {
    console.log("[CanvasSound] documentchange batch size:", event.documentChanges.length);
    let sawDeleteInstance = false;
    let sawCreateNonInstance = false;
    let sawDeleteNonInstance = false;
    let sawCreateInstance = false;
    const debugChanges = [];
    for (const change of event.documentChanges) {
        if (change.type === "CREATE") {
            if (isSceneNode(change.node)) {
                debugChanges.push(`CREATE:${change.node.type}:${change.id}`);
                if (change.node.type === "INSTANCE") {
                    sawCreateInstance = true;
                }
                else {
                    sawCreateNonInstance = true;
                }
            }
            continue;
        }
        if (change.type === "DELETE") {
            debugChanges.push(`DELETE:${change.node.type}:${change.id}`);
            const wasInstance = change.node.type === "INSTANCE";
            if (wasInstance) {
                sawDeleteInstance = true;
            }
            else {
                sawDeleteNonInstance = true;
            }
            continue;
        }
        if (change.type === "PROPERTY_CHANGE" && isSceneNode(change.node)) {
            debugChanges.push(`PROPERTY_CHANGE:${change.node.type}:${change.id}:${change.properties.join(",")}`);
            continue;
        }
    }
    if (debugChanges.length > 0) {
        console.log("[CanvasSound] batch changes:", debugChanges.join(" | "));
    }
    // Heuristic for "detach instance":
    // usually appears as instance deletion + non-instance creation in one batch,
    // but sometimes only instance deletion is reported in a nearby batch.
    const detachDetected = sawDeleteInstance || (sawDeleteInstance && sawCreateNonInstance);
    const likelyUndoDetach = sawDeleteNonInstance && sawCreateInstance;
    if (detachDetected && !likelyUndoDetach && !previousWasDetach) {
        console.log("[CanvasSound] Detach detected");
        emitSound("detach");
        previousWasDetach = true;
        return;
    }
    previousWasDetach = false;
}
const onDocumentChange = (event) => {
    processDocumentChanges(event);
};
function initializeMonitoring() {
    return __awaiter(this, void 0, void 0, function* () {
        // Required in dynamic-page mode before registering documentchange listeners.
        yield figma.loadAllPagesAsync();
        console.log("[CanvasSound] All pages loaded");
        figma.on("documentchange", onDocumentChange);
        console.log("[CanvasSound] documentchange listener attached");
    });
}
figma.ui.onmessage = (msg) => {
    if (msg.type === "ui-ready") {
        console.log("[CanvasSound] UI ready");
        isUiReady = true;
        figma.ui.postMessage({ type: "status", text: "listening for instance detach..." });
        if (queuedSound) {
            console.log("[CanvasSound] Playing queued sound:", queuedSound);
            figma.ui.postMessage({ type: "play-sound", sound: queuedSound });
            queuedSound = null;
        }
        return;
    }
    if (msg.type === "close") {
        console.log("[CanvasSound] Plugin closing");
        figma.off("documentchange", onDocumentChange);
        figma.closePlugin();
    }
};
void initializeMonitoring().catch((error) => {
    console.error("[CanvasSound] Failed to initialize monitoring:", error);
    figma.notify("Failed to initialize plugin monitoring.", { error: true });
});
