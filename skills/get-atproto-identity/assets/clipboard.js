const selectStep = (id) => {
  const step = document.getElementById(id)
  if (step?.matches('details.setup-step')) step.open = true
}

document.querySelectorAll('nav a[href^="#"]').forEach((link) => {
  link.addEventListener('click', () => selectStep(link.hash.slice(1)))
})
selectStep(location.hash.slice(1))

document.querySelectorAll('[data-copy]').forEach((button) => {
  button.addEventListener('click', async () => {
    const field = document.getElementById(button.dataset.copy)
    const status = document.getElementById(button.dataset.status)
    try {
      await navigator.clipboard.writeText(field.value)
      status.textContent = 'Copied'
    } catch {
      field.focus()
      field.select()
      status.textContent = 'Text selected. Copy it with your keyboard.'
    }
  })
})
