// The article and code blocks work without JavaScript or clipboard permissions.
if (navigator.clipboard?.writeText) {
  for (const block of document.querySelectorAll("pre[data-copy]")) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Copy " + block.dataset.copy;
    const status = document.createElement("span");
    status.setAttribute("role", "status");
    button.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(block.textContent);
        status.textContent = " Copied";
      } catch {
        status.textContent = " Select the text above and copy it manually.";
      }
    });
    const controls = document.createElement("p");
    controls.append(button, status);
    block.after(controls);
  }
}
