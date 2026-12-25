// Safe: the post-message finder reports nothing here. The receiver checks
// the sender's origin against the one it was given and the source against
// the frame it expects, and accepts only a finite number. The sender names
// the target origin.

export function listen(frame, expectedOrigin) {
  window.addEventListener('message', (event) => {
    if (event.origin !== expectedOrigin || event.source !== frame.contentWindow) {
      return
    }
    const height = Number(event.data && event.data.height)
    if (!Number.isFinite(height) || height < 0) {
      return
    }
    frame.style.height = `${Math.round(height)}px`
  })
}

export function sendToken(frame, token, targetOrigin) {
  frame.contentWindow.postMessage({ token }, targetOrigin)
}
