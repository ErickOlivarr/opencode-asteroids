---
description: Crea un git worktree en .worktrees/ a partir de una descripcion de tarea.
agent: build
---

Analiza el siguiente argumento, que describe la tarea o cambio a realizar,
y deriva un nombre corto en **kebab-case** (minusculas, sin espacios, solo
letras, numeros y guiones) que represente de forma adecuada la tarea en
base al contexto dado.

Argumento: $ARGUMENTS

Una vez decidido el nombre, ejecuta **unicamente** este comando con la
herramienta bash, sin hacer nada mas — no te cambies de directorio, no
anadas pasos adicionales, no inicialices nada:

    git worktree add .worktrees/<nombre>

Reporta solo el resultado del comando.