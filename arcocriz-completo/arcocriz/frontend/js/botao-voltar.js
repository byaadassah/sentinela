const botaoVoltar = document.createElement("button");
botaoVoltar.type = "button";
botaoVoltar.className = "botao-voltar";
botaoVoltar.textContent = "← Voltar";
botaoVoltar.setAttribute("aria-label", "Voltar à página anterior");
botaoVoltar.addEventListener("click", () => window.history.back());

document.body.appendChild(botaoVoltar);
