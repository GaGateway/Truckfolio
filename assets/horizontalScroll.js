// Map a vertical mouse wheel to the horizontal photo lists. Leave native
// trackpad horizontal scrolling, pinch zoom and page scrolling at the ends alone.
export function horizontalWheelDelta(deltaX, deltaY, deltaMode, clientWidth, ctrlKey = false, shiftKey = false) {
    if (ctrlKey || shiftKey || !Number.isFinite(deltaX) || !Number.isFinite(deltaY) || Math.abs(deltaX) >= Math.abs(deltaY))
        return 0;
    return deltaY * (deltaMode === 1 ? 16 : deltaMode === 2 ? clientWidth : 1);
}
export function handleHorizontalWheel(event) {
    if (event.defaultPrevented || !event.cancelable || !(event.target instanceof Element))
        return;
    const strip = event.target.closest('.thumb-strip,.imported-thumbs');
    if (!strip)
        return;
    const delta = horizontalWheelDelta(event.deltaX, event.deltaY, event.deltaMode, strip.clientWidth, event.ctrlKey, event.shiftKey);
    const limit = strip.scrollWidth - strip.clientWidth;
    if (!delta || limit <= 0)
        return;
    const current = strip.scrollLeft;
    const next = Math.max(0, Math.min(limit, current + delta));
    if ((delta < 0 && current <= 0) || (delta > 0 && current >= limit - 1) || next === current)
        return;
    event.preventDefault();
    strip.scrollLeft = next;
}
