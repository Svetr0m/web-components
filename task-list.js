(() => {
  const uid = () =>
    (crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`);

  class TaskList extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });

      /** @type {{id:string, text:string, done:boolean}[]} */
      this.tasks = [];
      this.nodeById = new Map();
      this._raf = 0;
      this._pending = false;

      this.shadowRoot.innerHTML = `
        <style>
          :host {
            display:block;
            border: 1px solid #e5e7eb;
            border-radius: 14px;
            padding: 18px;
            background: #fff;
            box-shadow: 0 6px 24px rgba(0,0,0,.06);
          }

          h2 {
            margin: 0 0 12px;
            font-size: 18px;
          }

          form {
            display: flex;
            gap: 10px;
            margin-bottom: 12px;
          }

          input[type="text"]{
            flex: 1;
            padding: 10px 12px;
            border: 1px solid #d1d5db;
            border-radius: 10px;
            outline: none;
            font-size: 14px;
          }
          input[type="text"]:focus{
            border-color: #9ca3af;
          }

          button {
            padding: 10px 12px;
            border: 1px solid #d1d5db;
            background: #f9fafb;
            border-radius: 10px;
            cursor: pointer;
            font-size: 14px;
          }
          button:hover { background: #f3f4f6; }

          .meta {
            display:flex;
            justify-content: space-between;
            align-items: center;
            gap: 10px;
            margin: 8px 0 0;
            color:#6b7280;
            font-size: 12px;
          }

          ul {
            list-style: none;
            padding: 0;
            margin: 0;
          }

          li {
            display:flex;
            align-items: center;
            gap: 10px;
            padding: 10px 8px;
            border-top: 1px solid #f3f4f6;
          }

          .text {
            flex: 1;
            font-size: 14px;
            line-height: 1.25rem;
            word-break: break-word;
          }

          li.done .text {
            text-decoration: line-through;
            color: #9ca3af;
          }

          .danger {
            border-color: #fecaca;
            background: #fff1f2;
          }
          .danger:hover {
            background: #ffe4e6;
          }

          .hint {
            color:#9ca3af;
          }
        </style>

        <h2>Список задач</h2>

        <form id="form" autocomplete="off">
          <input id="input" type="text" placeholder="Введите задачу и нажмите Enter" />
          <button type="submit">Добавить</button>
        </form>

        <ul id="list" aria-label="tasks"></ul>

        <div class="meta">
          <span id="count">0 задач</span>
          <span class="hint">Клик по чекбоксу — выполнить, по 🗑 — удалить</span>
        </div>
      `;

      this.$form = this.shadowRoot.getElementById("form");
      this.$input = this.shadowRoot.getElementById("input");
      this.$list = this.shadowRoot.getElementById("list");
      this.$count = this.shadowRoot.getElementById("count");

      this._onSubmit = this._onSubmit.bind(this);
      this._onListClick = this._onListClick.bind(this);
    }

    connectedCallback() {
      this.$form.addEventListener("submit", this._onSubmit);
      this.$list.addEventListener("click", this._onListClick);

      this._scheduleRender();
    }

    disconnectedCallback() {
      this.$form.removeEventListener("submit", this._onSubmit);
      this.$list.removeEventListener("click", this._onListClick);
      if (this._raf) cancelAnimationFrame(this._raf);
    }

    addTask(text) {
      const trimmed = String(text).trim();
      if (!trimmed) return;
      const task = { id: uid(), text: trimmed, done: false };
      this.tasks.push(task);
      this._patchAdd(task);
      this._updateCount();
    }

    toggleTask(id) {
      const t = this.tasks.find(x => x.id === id);
      if (!t) return;
      t.done = !t.done;
      this._patchUpdate(t);
      this._updateCount();
    }

    removeTask(id) {
      const idx = this.tasks.findIndex(x => x.id === id);
      if (idx === -1) return;
      this.tasks.splice(idx, 1);
      this._patchRemove(id);
      this._updateCount();
    }

    _onSubmit(e) {
      e.preventDefault();
      const value = this.$input.value;
      this.addTask(value);
      this.$input.value = "";
      this.$input.focus();
    }

    _onListClick(e) {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;

      const li = btn.closest("li[data-id]");
      if (!li) return;

      const id = li.getAttribute("data-id");
      const action = btn.getAttribute("data-action");

      if (action === "toggle") this.toggleTask(id);
      if (action === "remove") this.removeTask(id);
    }

    _createTaskNode(task) {
      const li = document.createElement("li");
      li.setAttribute("data-id", task.id);
      li.className = task.done ? "done" : "";

      li.innerHTML = `
        <button type="button" data-action="toggle" aria-label="toggle">
          ${task.done ? "✅" : "☐"}
        </button>
        <span class="text"></span>
        <button type="button" class="danger" data-action="remove" aria-label="remove">🗑</button>
      `;

      li.querySelector(".text").textContent = task.text;
      return li;
    }

    _patchAdd(task) {
      const node = this._createTaskNode(task);
      this.nodeById.set(task.id, node);
      this.$list.appendChild(node);
    }

    _patchUpdate(task) {
      const node = this.nodeById.get(task.id);
      if (!node) return;

      node.classList.toggle("done", task.done);
      const toggleBtn = node.querySelector('[data-action="toggle"]');
      if (toggleBtn) toggleBtn.textContent = task.done ? "✅" : "☐";
    }

    _patchRemove(id) {
      const node = this.nodeById.get(id);
      if (node) node.remove();
      this.nodeById.delete(id);
    }

    _updateCount() {
      const total = this.tasks.length;
      const done = this.tasks.filter(t => t.done).length;
      this.$count.textContent = `${total} задач • выполнено: ${done}`;
    }

    _scheduleRender() {
      if (this._pending) return;
      this._pending = true;

      this._raf = requestAnimationFrame(() => {
        this._pending = false;
        this._renderAll();
      });
    }

    _renderAll() {
      this.nodeById.clear();
      this.$list.replaceChildren();

      for (const task of this.tasks) {
        const node = this._createTaskNode(task);
        this.nodeById.set(task.id, node);
        this.$list.appendChild(node);
      }
      this._updateCount();
    }
  }

  customElements.define("task-list", TaskList);
})();
