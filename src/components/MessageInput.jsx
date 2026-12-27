export default function MessageInput(props) {
  function submitOnEnter(event) {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return
    event.preventDefault()
    if (!event.repeat) event.currentTarget.form.requestSubmit()
  }
  return <textarea aria-label="Message" rows={1} {...props} onKeyDown={submitOnEnter} />
}
