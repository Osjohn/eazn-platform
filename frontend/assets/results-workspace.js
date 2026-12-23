"use strict";
const resultsWorkspace = (() => {
  function status(provider, state) {
    const node = document.querySelector('[data-provider-status="'+provider+'"]');
    if (!node) return;
    node.dataset.state = state;
    node.textContent = {connected:"Connected", attention:"Needs attention", available:"Available to connect", unknown:"Check connection"}[state];
  }

  function row(title, detail, source) {
    const item = document.createElement("li");
    item.className = "resultItem";
    const heading = document.createElement("strong");
    heading.textContent = title;
    const meta = document.createElement("p");
    meta.textContent = [source,detail].filter(Boolean).join(" · ");
    item.append(heading,meta);
    return item;
  }

  function action(item, label, href) {
    if (!href) return;
    const link = document.createElement("a");
    link.className = "resultAction";
    link.textContent = typeof eaznT==="function"?eaznT(label):label;
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    item.append(link);
    return link;
  }

  function joinCall(item, value, title) {
    const href = typeof safeCallLink === "function" ? safeCallLink(value) : "";
    if (!href) return false;
    const link = action(item, "Join call", href);
    link.className += " joinCall";
    if (title) link.setAttribute("aria-label", link.textContent + ": " + title);
    return true;
  }

  return {status,row,action,joinCall};
})();
