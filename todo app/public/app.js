const app = document.querySelector("#app"), error = document.querySelector("#error");

async function api(path, method = "GET", body) {
  const res = await fetch("/api/" + path, { method, headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== "login") location.href = "/login";
  if (!res.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}
// Builds elements with text nodes only, so user input is never read as HTML
function el(tag, props = {}, ...kids) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
}
async function run(fn) {
  error.textContent = "";
  try { await fn(); } catch (e) { error.textContent = e.message; }
}
const button = (label, onclick, props) => el("button", { type: "button", textContent: label, onclick, ...props });
const change = (...args) => run(async () => { await api(...args); await render(); });

function addForm(placeholder, submit) {
  const input = el("input", { placeholder, ariaLabel: placeholder, maxLength: 500 });
  return el("form", { onsubmit: (e) => { e.preventDefault(); submit(input.value); } }, input, el("button", { className: "main", textContent: "Add" }));
}
function ask(label, old, path, key) {
  const value = prompt(label, old);
  if (value !== null) change(path, "PATCH", { [key]: value });
}

const link = (href, text, className = "") => el("a", { href, textContent: text, className });

function auth(isNew) {
  const email = el("input", { type: "email", autocomplete: "email" });
  const password = el("input", { type: "password", autocomplete: isNew ? "new-password" : "current-password" });
  const submit = (e) => {
    e.preventDefault();
    run(async () => {
      await api(isNew ? "signup" : "login", "POST", { email: email.value, password: password.value });
      location.replace("/");
    });
  };
  app.replaceChildren(
    link("/about", "Back to home"),
    el("section", {},
      el("h1", { textContent: isNew ? "Create your account" : "Log in" }),
      el("form", { className: "auth", noValidate: true, onsubmit: submit },
        el("label", {}, "Email", email),
        el("label", {}, isNew ? "Password (at least 8 characters)" : "Password", password),
        el("button", { className: "main", textContent: isNew ? "Create account" : "Log in" })),
      el("p", {}, isNew ? "Already have an account? " : "New here? ", isNew ? link("/login", "Log in") : link("/signup", "Create an account"))));
}

async function about() {
  const signedIn = (await fetch("/api/me")).ok;
  const sample = [["Make an account", true], ["Start a list for anything", false], ["Tick things off as you go", false]];
  app.replaceChildren(
    el("h1", { textContent: "Write it down. Tick it off." }),
    el("p", { textContent: "Keep separate lists for work, shopping or study. They are private to you and saved online, so they follow you to your phone and computer." }),
    el("section", {}, el("h2", { textContent: "Try it" }), el("ul", {}, ...sample.map(([text, done]) => {
      const row = el("li", { className: done ? "done" : "" });
      row.append(el("label", {}, el("input", { type: "checkbox", checked: done, onchange: (e) => row.classList.toggle("done", e.target.checked) }), el("span", { textContent: text })));
      return row;
    }))),
    el("nav", {}, ...(signedIn ? [link("/", "Back to your lists", "main")] : [link("/signup", "Create account", "main"), link("/login", "Log in")])));
}

async function render() {
  const [me, lists] = await Promise.all([api("me"), api("lists")]);
  app.replaceChildren(
    el("header", {}, link("/about", "Home"), el("span", { textContent: me.email }), button("Log out", () => run(async () => { await api("logout", "POST"); location.href = "/login"; }))),
    el("h1", { textContent: "Your lists" }),
    addForm("New list name", (name) => change("lists", "POST", { name })),
    ...(lists.length ? [] : [el("p", { textContent: "No lists yet. Name one above to start." })]),
    ...lists.map((list) => el("section", {},
      el("header", {}, el("h2", { textContent: list.name }),
        button("Rename", () => ask("List name", list.name, "lists/" + list.id, "name")),
        button("Delete list", () => confirm(`Delete "${list.name}" and all its items?`) && change("lists/" + list.id, "DELETE"))),
      el("p", { textContent: `${list.items.filter((i) => !i.done).length} open` }),
      el("ul", {}, ...list.items.map((item) => el("li", { className: item.done ? "done" : "" },
        el("input", { type: "checkbox", checked: item.done, ariaLabel: "Done: " + item.text, onchange: (e) => change("items/" + item.id, "PATCH", { done: e.target.checked }) }),
        el("span", { textContent: item.text }),
        button("Edit", () => ask("Item text", item.text, "items/" + item.id, "text")),
        button("Delete", () => change("items/" + item.id, "DELETE"))))),
      addForm("New item", (text) => change(`lists/${list.id}/items`, "POST", { text })))));
}

// Reload pages restored by the Back button, so lists never show after logging out
addEventListener("pageshow", (e) => { if (e.persisted) location.reload(); });

const path = location.pathname;
if (path === "/login" || path === "/signup") auth(path === "/signup");
else if (path === "/about") run(about);
else run(render);
