// Planted: the post-message finder reports both functions in this file.
// The receiver acts on a message from any window, and the sender hands a
// token to whatever document the frame has navigated to.

export function listen(frame) {
  window.addEventListener('message', (event) => {
    const data = event.data
    frame.style.height = `${data.height}px`
    if (data.navigate) {
      window.location.href = data.navigate
    }
  })
}

export function sendToken(frame, token) {
  frame.contentWindow.postMessage({ token }, '*')
}
