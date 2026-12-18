const socket = io();
const list = document.getElementById("notifications");
const badge = document.querySelector(".bi-bell + .badge");
let unread = 0;

function notify(text) {
  const item = document.createElement("li");
  const message = document.createElement("p");
  message.className = "px-3 pt-2 text-break";
  message.textContent = text;
  item.append(message);
  list.prepend(item);
  if (list.childElementCount > 30) list.lastElementChild.remove();
  badge.textContent = String(++unread);
  badge.classList.add("show-badge");
}

document
  .querySelector(".bi-bell")
  .parentElement.addEventListener("click", () => {
    unread = 0;
    badge.textContent = "";
    badge.classList.remove("show-badge");
  });
socket.on("newRequest", ({ category, details }) =>
  notify("New request in " + category + " — " + details),
);
socket.on("newOffer", ({ bid, comments }) =>
  notify("New offer of $" + bid + " — " + comments),
);
