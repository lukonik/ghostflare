function discussion(section) {
  const { postId, member, paid, commentsMode, publication, disabled } = section.dataset;
  const paidOnly = commentsMode === "paid";
  const commentingDisabled = disabled === "true";
  const canComment = Boolean(member) && (!paidOnly || paid === "true") && !commentingDisabled;
  const base = "/members/api/comments/";
  const title = section.querySelector("h2");
  let roots = [];
  let commentTotal;
  let nextPage = 1;
  let pendingLoad;
  let pendingSort;
  let loadedPages = 0;
  let writing = false;
  const bestOrder = "count__net_score desc, created_at desc";
  let order = bestOrder;
  const drafts = new Map();

  function node(tag, text, className) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  function button(label, onClick, className) {
    const element = node("button", label, className);
    element.type = "button";
    if (onClick) element.addEventListener("click", onClick);
    return element;
  }

  function controlIcon(name) {
    const paths = {
      like: [
        "M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z",
        "M7 10v12",
      ],
      dislike: [
        "M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z",
        "M17 14V2",
      ],
      reply: ["M2 10l8-8v5c6 0 11 3 12 11-3-4-7-5-12-5v5Z"],
      down: ["M1 7.5 12 18.5 23 7.5"],
      loading: ["M4 12a8 8 0 0 1 16 0"],
      more: ["M4.5 16h.01 M12 16h.01 M19.5 16h.01"],
      link: [
        "M10 13a5 5 0 0 0 7 0l4-4a5 5 0 0 0-7-7l-2 2",
        "M14 11a5 5 0 0 0-7 0l-4 4a5 5 0 0 0 7 7l2-2",
      ],
      check: ["M4 12l5 5L20 6"],
      sent: ["M22 10a10 10 0 1 1-4-6", "M7 12l4 4L22 5"],
      close: ["M1 23 23 1M1 1l22 22"],
      edit: ["M3 17 17 3a3 3 0 0 1 4 4L7 21l-5 1z", "M14 6l4 4"],
      delete: ["M3 6h18M9 6V3h6v3M6 6v15h12V6M10 10v7M14 10v7"],
      report: ["M4 22V4q4-3 8 0t8 0v11q-4 3-8 0t-8 0"],
      external: ["M15 3h6v6M10 14 21 3M10 4H4v16h16v-6"],
      hide: ["M3 3l18 18M9 5q8-2 13 7l-3 4M5 7l-3 5q6 10 14 6M9 9a4 4 0 0 0 6 6"],
      show: ["M2 12Q12-5 22 12Q12 29 2 12Z", "M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0"],
      pin: ["M9 3h6M10 3l-1 9-3 3h12l-3-3-1-9M12 15v6"],
      unpin: ["M3 3l18 18M9 3h6M14 3l1 8M9 9v3l-3 3h9M12 15v6"],
    };
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    for (const [key, value] of Object.entries({
      "aria-hidden": "true",
      width: "16",
      height: "16",
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": name === "more" ? "4.5" : "1.75",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    }))
      svg.setAttribute(key, value);
    for (const path of paths[name]) {
      const shape = document.createElementNS(ns, "path");
      shape.setAttribute("d", path);
      svg.append(shape);
    }
    return svg;
  }

  function avatar(name) {
    const parts = name.trim().split(/\s+/u);
    const initials = (parts.length > 1 ? [parts[0], parts.at(-1)] : parts)
      .map((word) => Array.from(word)[0])
      .join("");
    const element = node("span", initials.toUpperCase(), "gh-comment-avatar");
    const hash = Math.abs(
      Array.from(name).reduce((value, part) => part.codePointAt(0) + ((value << 5) - value), 0),
    );
    element.style.backgroundColor = `hsl(${hash % 360} 60% ${28 + (hash % 20)}%)`;
    element.setAttribute("aria-hidden", "true");
    return element;
  }

  function timeLabel(date) {
    const now = new Date();
    const seconds = Math.round((now - date) / 1000);
    if (seconds < 60) return "Just now";
    const minutes = Math.round(seconds / 60);
    if (minutes === 1) return "One min ago";
    if (minutes < 60) return `${minutes} mins ago`;
    const hours = Math.round(minutes / 60);
    if (hours === 1) return "One hour ago";
    // Compare calendar dates independently of changes in the local UTC offset.
    const day = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
    const days = (day(now) - day(date)) / 86400000;
    if (days === 1) return "Yesterday";
    if (days < 1) return `${hours} hrs ago`;
    const month = date.toLocaleString("en-US", { month: "short" });
    const year = date.getFullYear() === now.getFullYear() ? "" : " " + date.getFullYear();
    return `${date.getDate()} ${month}${year}`;
  }

  function timestamp(date) {
    const pad = (value) => String(value).padStart(2, "0");
    const month = date.toLocaleString("en-US", { month: "short" });
    return `${pad(date.getDate())} ${month} ${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function portal(action, label, className, commentId) {
    return button(
      label,
      () => {
        if (commentId) {
          const destination = new URL(location.href);
          destination.hash = "ghost-comments-" + commentId;
          location.hash = "#/portal/signin?redirect=" + encodeURIComponent(destination.href);
        } else location.hash = `#/portal/${action}`;
      },
      className,
    );
  }

  async function request(path, method = "GET", body, prefix = base) {
    const headers = { Accept: "application/json" };
    if (member && method !== "GET") headers["X-Ghostflare-Member"] = member;
    if (body || path.endsWith("/report/")) headers["Content-Type"] = "application/json";
    const response = await fetch(prefix + path, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      credentials: "same-origin",
      mode: "same-origin",
      redirect: "error",
      cache: "no-store",
    });
    if (!response.ok) {
      const detail = await response.json().catch(() => null);
      throw new Error(
        detail?.errors?.[0]?.message ?? "Unable to complete your request. Try again.",
      );
    }
    return response;
  }

  function commentPath(id) {
    return `${encodeURIComponent(id)}/`;
  }

  function receiveMarkup(target, html) {
    const template = document.createElement("template");
    template.innerHTML = html ?? "";
    const allowed = new Set([
      "P",
      "BR",
      "STRONG",
      "B",
      "EM",
      "I",
      "S",
      "U",
      "CODE",
      "PRE",
      "UL",
      "OL",
      "LI",
      "BLOCKQUOTE",
      "A",
    ]);
    function append(source, parent) {
      for (const child of source.childNodes) {
        if (child.nodeType === Node.TEXT_NODE) {
          parent.append(child.textContent);
        } else if (allowed.has(child.tagName)) {
          let element = node(child.tagName.toLowerCase());
          if (child.tagName === "A") {
            const href = child.getAttribute("href");
            const url = href && URL.canParse(href, location.href) && new URL(href, location.href);
            if (url && ["https:", "http:", "mailto:"].includes(url.protocol)) {
              element.target = "_blank";
              element.rel = "ugc noopener noreferrer nofollow";
              element.setAttribute("href", href);
            } else {
              element = node("span");
            }
          }
          append(child, element);
          parent.append(element);
        }
      }
    }
    append(template.content, target);
  }

  function commentLines(text) {
    const result = document.createDocumentFragment();
    const lines = text.split("\n");
    for (const [index, line] of lines.entries()) {
      if (index) result.append(node("br"));
      result.append(line);
    }
    return result;
  }

  function compose(text) {
    const paragraph = node("p");
    paragraph.append(commentLines(text));
    return paragraph.outerHTML;
  }

  function editedHtml(markup) {
    const copy = markup.cloneNode(true);
    copy.querySelector("br[data-caret]")?.remove();
    // Only visible text can add a line break. A newline inside an href
    // belongs to the saved destination.
    const walker = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT);
    let text = walker.nextNode();
    while (text) {
      const next = walker.nextNode();
      if (text.data.includes("\n")) text.replaceWith(commentLines(text.data));
      text = next;
    }
    // Replacing the entire selection can remove the paragraph itself.
    return copy.querySelector("p") ? copy.innerHTML : "<p>" + copy.innerHTML + "</p>";
  }

  function editableMarkup(html) {
    // The displayed paragraph may be wrapped in a temporary permalink mark.
    // Start Edit from the saved HTML through the same filter as the reader.
    const content = node("div");
    receiveMarkup(content, html);
    // Keep the filtered blocks together. Flattening to innerText loses the
    // boundary between the quoted paragraphs and the author's own words.
    if (
      content.childNodes.length === 2 &&
      content.querySelector(":scope > blockquote + p") &&
      // A displayed span can stand in for a stored link. Keep the original
      // HTML on an unchanged save when the quote contains other formatting.
      !content.querySelector(":not(blockquote, p, br)")
    ) {
      return content;
    }
    // Keep each destination on its own anchor, even when the labels match.
    // A display-only span or nested formatting must not replace saved markup.
    const paragraph = content.firstChild;
    if (content.childNodes.length !== 1 || paragraph.nodeName !== "P") return;
    const [first, second, extra] = paragraph.children;
    const textLink = (element) => element?.matches("a[href]") && !element.childElementCount;
    if (!extra && textLink(first) && (!second || second.nodeName === "BR" || textLink(second))) {
      return content;
    }
  }

  async function write(path, method, body) {
    if (writing) throw new Error("Wait for the current action to finish.");
    writing = true;
    try {
      const response = await request(path, method, body);
      if (path === "" || method === "PUT") return await response.json();
      await response.text();
    } finally {
      writing = false;
    }
  }

  function confirmAction(trigger, heading, text, label, action, onSuccess) {
    const dialog = node("dialog", "", "gh-comments-dialog");
    const dialogTitle = node("h3", heading);
    dialogTitle.id = "comment-action-title";
    dialog.setAttribute("aria-labelledby", dialogTitle.id);
    const error = node("p", "", "gh-comments-error");
    error.setAttribute("role", "alert");
    const cancel = button("Cancel", () => dialog.close());
    cancel.autofocus = true;
    const submit = button(
      label,
      async () => {
        submit.disabled = true;
        cancel.disabled = true;
        error.textContent = "";
        try {
          await action();
          dialog.close();
          await onSuccess();
        } catch (failure) {
          error.textContent = failure.message;
        } finally {
          submit.disabled = false;
          cancel.disabled = false;
        }
      },
      "gh-button",
    );
    const controls = node("div", "", "gh-comments-actions");
    controls.append(cancel, submit);
    dialog.append(dialogTitle, node("p", text), error, controls);
    dialog.addEventListener("cancel", (event) => {
      if (submit.disabled) event.preventDefault();
    });
    dialog.addEventListener(
      "close",
      () => {
        dialog.remove();
        trigger.focus();
      },
      { once: true },
    );
    section.append(dialog);
    dialog.showModal();
  }

  const loading = node("div", "", "gh-comments-loading");
  loading.dataset.testid = "loading";
  loading.setAttribute("role", "status");
  loading.setAttribute("aria-label", "Loading comments");
  loading.hidden = true;
  loading.append(controlIcon("loading"));
  section.prepend(loading);
  const intro = node("div", "", "gh-comments-intro");
  const commentCount = node("span", "", "gh-comments-muted");
  commentCount.dataset.testid = "count";
  title.after(commentCount);
  const status = node("p", "", "gh-comments-status");
  status.setAttribute("role", "status");
  const permalinkStatus = node("div", "", "gh-comments-missing");
  permalinkStatus.setAttribute("role", "status");
  const list = node("div", "", "gh-comment-list");
  list.dataset.testid = "comment-elements";
  const sort = node("div", "Sort by:", "gh-comments-sort");
  const sorting = node("div");
  sorting.dataset.testid = "comments-sorting-form";
  const options = new Map([
    [bestOrder, "Best"],
    ["created_at desc", "Newest"],
    ["created_at asc", "Oldest"],
  ]);
  const sortLabel = document.createTextNode(options.get(order));
  const sortButton = button("", () => showOptions(!choices.isConnected));
  sortButton.append(sortLabel, controlIcon("down"));
  sortButton.setAttribute("aria-haspopup", "menu");
  sortButton.setAttribute("aria-expanded", "false");
  const choices = node("div", "", "gh-comments-options");
  choices.setAttribute("role", "menu");
  choices.setAttribute("aria-label", "Sort by");
  function showOptions(open) {
    if (open) sorting.append(choices);
    else choices.remove();
    sortButton.setAttribute("aria-expanded", String(open));
  }
  let latestSort;
  for (const [value, label] of options) {
    const item = button(label, async () => {
      showOptions(false);
      sortLabel.data = label;
      const pending = load(true, { pages: 1, sortBy: value });
      latestSort = pending;
      if (!(await pending) && latestSort === pending) sortLabel.data = options.get(order);
    });
    item.setAttribute("role", "menuitem");
    choices.append(item);
  }
  sorting.append(sortButton);
  sort.append(sorting);
  sort.hidden = true;

  const more = button("", () => void load(false, { manual: true }), "gh-comments-load-more");
  const moreLabel = node("span");
  more.append(moreLabel);
  more.dataset.testid = "pagination-component";
  more.hidden = true;
  const retry = button("Retry", () => void load(true), "gh-comments-more");
  retry.hidden = true;
  section.append(permalinkStatus, intro, sort, status, retry, list, more);

  function addComment(html, parent, replyTo) {
    return write("", "POST", {
      comments: [
        { post_id: postId, status: "published", html, parent_id: parent, in_reply_to_id: replyTo },
      ],
    });
  }

  function replySnippet(content) {
    // Preview the answer itself, omitting any earlier comments it quotes.
    const copy = content.cloneNode(true);
    for (const quote of copy.querySelectorAll("blockquote")) quote.remove();
    return copy.textContent.replace(/\s+/g, " ").trim().slice(0, 100);
  }

  function composer(placeholder, draft) {
    const edit = draft?.editing;
    const reply = draft && !edit;
    const element = node(
      "form",
      "",
      edit ? "gh-comment-edit" : reply ? "gh-comment-reply" : "gh-comment-composer",
    );
    element.dataset.testid = edit ? "form" : reply ? "reply-form" : "main-form";
    const field = node("div", "", "gh-composer-field");
    field.dataset.testid = "form-editor";
    const markup = draft?.markup;
    const input = node(markup ? "div" : "textarea");
    input.dataset.testid = "editor";
    input.setAttribute("aria-label", edit ? "Edit comment" : reply ? "Reply" : "Comment");
    if (markup) {
      for (const child of markup.childNodes) input.append(child.cloneNode(true));
      input.contentEditable = "plaintext-only";
      input.setAttribute("role", "textbox");
      input.setAttribute("aria-multiline", "true");
      input.dataset.placeholder = placeholder;
      input.addEventListener("click", (event) => {
        if (event.target.closest("a")) event.preventDefault();
      });
    } else {
      input.rows = 1;
      input.value = draft?.value ?? "";
      input.placeholder = placeholder;
    }
    const value = () => (markup ? input.textContent : input.value);
    const submit = button("", null, "gh-composer-submit");
    submit.type = "submit";
    submit.disabled = !value();
    submit.dataset.testid = "submit-form-button";
    const spinner = node("span", "", "gh-composer-spinner");
    spinner.dataset.testid = "button-spinner";
    spinner.hidden = true;
    submit.append(spinner);
    const actions = node("div", "", "gh-composer-actions");
    if (draft) actions.append(button("Cancel", draft.close, "gh-edit-cancel"));
    if (edit) {
      submit.append("Save");
    } else {
      const name = section.dataset.name || "Anonymous";
      const portrait = avatar(name);
      portrait.dataset.testid = "avatar-background";
      portrait.addEventListener("click", () => input.focus());
      const header = node("div", "", "gh-composer-header");
      header.dataset.testid = "form-header";
      header.append(
        node("strong", name),
        node("span", section.dataset.expertise || "Add your expertise"),
      );
      if (draft?.snippet) {
        const preview = node("div", "Reply to:\u00a0", "gh-reply-snippet");
        preview.dataset.testid = "replying-to";
        preview.append(node("b", draft.snippet));
        header.append(preview);
      }
      element.append(portrait, header);
      submit.append(
        node("span", reply ? "Add reply" : "Add comment"),
        node("span", reply ? "Reply" : "Comment"),
      );
    }
    actions.append(submit);
    const error = node("p", "", "gh-comments-error");
    error.setAttribute("role", "alert");
    field.append(input, actions);
    element.append(field, error);

    function update() {
      submit.disabled = !value();
      if (markup) return;
      input.style.height = "auto";
      input.style.height = input.scrollHeight + "px";
    }
    input.addEventListener("input", update);
    if (draft) requestAnimationFrame(update);
    field.addEventListener("click", (event) => {
      if (event.target === field) input.focus();
    });
    input.addEventListener("keydown", (event) => {
      if (event.isComposing || element.hasAttribute("aria-busy")) return;
      if (event.key === "Escape" && !event.ctrlKey && !event.metaKey) {
        if (draft) draft.close();
        else input.blur();
      }
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        // Ghost's hard-break extension runs before the window submit shortcut.
        if (markup) {
          const selection = document.getSelection();
          if (!selection.rangeCount) return;
          const range = selection.getRangeAt(0);
          if (!input.contains(range.commonAncestorContainer)) return;
          range.deleteContents();
          range.insertNode(node("br"));
          input.dispatchEvent(new Event("input"));
        } else if (
          // Keep untouched markup when the plain editor cannot splice a break into it.
          !draft?.formatted ||
          input.value !== draft.original ||
          input.selectionStart === input.value.length
        ) {
          input.setRangeText("\n", input.selectionStart, input.selectionEnd, "end");
          input.dispatchEvent(new Event("input"));
        }
        input.blur();
        element.requestSubmit();
      }
    });
    element.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (element.hasAttribute("aria-busy") || !value()) return;
      error.textContent = "";
      if (markup) input.contentEditable = "false";
      else input.readOnly = true;
      spinner.hidden = false;
      element.setAttribute("aria-busy", "true");
      try {
        if (draft) {
          const result = await draft.save(value());
          if (reply) await showSavedReply(result.comments[0], draft.close);
          else {
            draft.close();
            if (!draft.replaceEditedComment(result.comments[0]))
              await load(true, { afterEdit: true });
          }
        } else {
          const result = await addComment(compose(input.value));
          input.value = "";
          update();
          input.blur();
          // Ghost scrolls with the editor header still open. Clearing the busy
          // state afterward moves the saved text up by the height of the header.
          await showSavedQuestion(result.comments[0]);
        }
      } catch (failure) {
        error.textContent = failure.message;
      } finally {
        if (markup) input.contentEditable = "plaintext-only";
        else input.readOnly = false;
        spinner.hidden = true;
        element.removeAttribute("aria-busy");
      }
    });
    return element;
  }

  async function showSavedReply(saved, close) {
    const refresh = () => load(true, { savedId: saved.id });
    const parent = roots.find((comment) => comment.id === saved.parent_id);
    // In a focused thread the first visible row is a reply. The original
    // question still owns the reply list and the request for its updates.
    const row = document.getElementById("ghost-comments-" + (focusedId ?? saved.parent_id));
    const group = row?.querySelector(":scope > .gh-comment-replies");
    if (
      activeRead() ||
      typeof commentTotal !== "number" ||
      saved.status !== "published" ||
      parent?.status !== "published" ||
      (focusedId && threadFor(linkedId())?.root !== parent) ||
      row?.parentElement !== list ||
      !group ||
      document.getElementById("ghost-comments-" + saved.id)
    ) {
      close();
      return refresh();
    }

    // Ghost keeps the submitted form in place until the replies arrive.
    // The author can still open Edit on an earlier answer during this read.
    const data = await request(commentPath(parent.id) + "replies/?limit=100&page=1")
      .then((response) => response.json())
      .catch(() => null);
    close();
    // A sort, edit or second submission can replace the group during the read.
    // Keep the full refresh for incomplete or superseded results.
    const replies = data?.comments;
    const page = data?.meta?.pagination;
    if (
      activeRead() ||
      !group.isConnected ||
      drafts.has(parent.id) ||
      page?.page !== 1 ||
      page.next !== null ||
      !Array.isArray(replies) ||
      page.total !== replies.length ||
      !replies.every((item) => item?.parent_id === parent.id)
    )
      return refresh();

    // The list can predate the POST. Keep its order and use the saved
    // answer only when absent. Never replace a returned moderation state.
    const current = replies.find((item) => item.id === saved.id);
    if (current && current.status !== "published") return refresh();
    if (!current) replies.push(saved);

    parent.replies = replies;
    updateCount(commentTotal + 1);
    if (focusedId) {
      selectThread(linkedId(), true);
      // At the depth limit the answer is behind Read more replies. Keep
      // the current position instead of following the entry fragment again.
      if (!document.getElementById("ghost-comments-" + saved.id)) return;
    } else {
      if (activeMenu && group.contains(activeMenu.wrapper)) activeMenu.close();
      replaceReplies(group, renderReplies(parent.id, replies));
    }
    return jumpToComment({ savedId: saved.id });
  }

  function replaceReplies(group, replacement) {
    // The author may be typing in an earlier answer when the list arrives.
    // Restore only that editor, leaving the new reply in charge of scrolling.
    const field = ".gh-comment-edit :is(textarea, [contenteditable])";
    const input = group.querySelector(field + ":focus:read-write");
    const restore = input && rememberSelection(input);
    group.replaceWith(replacement);
    if (!restore) return;
    const answer = document.getElementById(input.closest(".gh-comment").id);
    const editor = answer?.querySelector(":scope > .gh-comment-body " + field);
    if (editor && replacement.contains(editor)) restore(editor);
  }

  function rememberSelection(input) {
    if (input instanceof HTMLTextAreaElement) {
      const { value, selectionStart, selectionEnd, selectionDirection } = input;
      return (editor) => {
        if (editor.value !== value) return;
        editor.focus({ preventScroll: true });
        editor.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
      };
    }
    // A text offset alone cannot distinguish the two sides of a hard break.
    // Map both ends of the selection to the same nodes in the cloned editor.
    const selection = document.getSelection();
    const { anchorNode, anchorOffset, focusNode, focusOffset } = selection;
    if (!input.contains(anchorNode) || !input.contains(focusNode)) return;
    return (editor) => {
      if (!input.isEqualNode(editor)) return;
      function copyOf(original) {
        if (original === input) return editor;
        const parent = original.parentNode;
        return copyOf(parent).childNodes[Array.prototype.indexOf.call(parent.childNodes, original)];
      }
      editor.focus({ preventScroll: true });
      selection.setBaseAndExtent(copyOf(anchorNode), anchorOffset, copyOf(focusNode), focusOffset);
    };
  }

  function showSavedQuestion(saved) {
    // Keep the refresh for incomplete reads. A concurrent read may already
    // include the new question.
    if (
      activeRead() ||
      typeof commentTotal !== "number" ||
      saved.status !== "published" ||
      document.getElementById("ghost-comments-" + saved.id)
    ) {
      return load(true);
    }
    // Ghost prepends the POST response without shifting the loaded page boundary.
    roots.unshift(saved);
    list.prepend(renderThread(saved));
    updateCount(commentTotal + 1);
    return jumpToComment({ savedId: saved.id });
  }

  function updateCount(total) {
    commentTotal = total;
    commentCount.textContent =
      typeof total === "number" ? `${total} ${total === 1 ? "comment" : "comments"}` : "";
    sort.hidden = (total ?? roots.length) <= 1 && !nextPage;
    if (sort.hidden) showOptions(false);
    renderIntro(total);
  }

  function revealReplyForm(element) {
    const bounds = element.getBoundingClientRect();
    if (bounds.top < 64 || bounds.bottom > innerHeight - 64) {
      element.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }

  function renderIntro(total) {
    const count = canComment ? roots.length : (total ?? roots.length);
    const heading = count ? "Join the discussion" : "Start the conversation";
    if (commentingDisabled) {
      const notice = node("section", "", "gh-comments-invite gh-comments-disabled");
      notice.dataset.testid = "commenting-disabled-box";
      const message = node("p", "You can't post comments in this publication. ");
      const support = node("a", "Contact support");
      support.href = "mailto:" + section.dataset.support;
      message.append(support, " for more information.");
      notice.append(node("h3", "Commenting disabled"), message);
      intro.replaceChildren(notice);
      return;
    }
    if (canComment) {
      const existing = intro.querySelector("textarea");
      if (existing) {
        existing.placeholder = heading;
        return;
      }
      const mainForm = composer(heading);
      intro.append(mainForm);
      document.addEventListener("keydown", (event) => {
        if (
          event.key.toLowerCase() !== "c" ||
          !loading.hidden ||
          event.repeat ||
          event.isComposing ||
          event.ctrlKey ||
          event.metaKey ||
          event.altKey ||
          event.shiftKey ||
          event.target.closest?.("input, textarea, select, [contenteditable], dialog") ||
          document.querySelector(":modal, :popover-open")
        )
          return;
        event.preventDefault();
        mainForm.querySelector("textarea").focus();
      });
      return;
    }
    intro.replaceChildren(invitation(heading, { empty: count === 0 }));
  }

  function invitation(heading, { empty, commentId }) {
    const german = document.documentElement.lang === "de";
    const germanGuest = german && empty && !member && commentsMode === "all";
    const cta = node("div", "", "gh-comments-invite");
    cta.dataset.testid = "cta-box";
    const headingNode = node("h3", germanGuest ? "Beginne das Gespräch" : heading);
    // Ghost styles the popup by membership and the inline heading by discussion size.
    if (commentId ? !member : !roots.length) headingNode.className = "gh-comments-first";
    const explain = node(
      "p",
      germanGuest ? "Werde Mitglied bei " : `Become a ${paidOnly ? "paid " : ""}member of `,
    );
    explain.append(
      node("strong", publication),
      germanGuest ? ", um Kommentare zu schreiben." : " to start commenting.",
    );
    const signUp = member
      ? portal("account/plans", "Upgrade now", "gh-comments-join")
      : portal("signup", germanGuest ? "Jetzt registrieren" : "Sign up now", "gh-comments-join");
    signUp.dataset.testid = "signup-button";
    cta.append(headingNode, explain, signUp);
    if (!member) {
      const signIn = node("p", germanGuest ? "Bist du bereits Mitglied?" : "Already a member?");
      const label = german ? "Einloggen" : "Sign in";
      const signInButton = portal("signin", label, "gh-comments-signin", commentId);
      signInButton.dataset.testid = "signin-button";
      signIn.append(signInButton);
      cta.append(signIn);
    }
    return cta;
  }

  let activeOverlay;
  function openPopup(heading, content) {
    // Keyboard navigation can reach another comment behind the open prompt.
    activeOverlay?.remove();
    const overlay = node("div", "", "gh-comments-overlay");
    const panel = node("div", "", "gh-comments-popup");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", heading);
    const close = button("", () => overlay.remove(), "gh-comments-close");
    close.setAttribute("aria-label", "Close");
    close.append(controlIcon("close"));
    panel.append(content, close);
    overlay.append(panel);
    overlay.addEventListener("mousedown", (event) => {
      if (event.target === overlay) overlay.remove();
    });
    // Ghost leaves keyboard focus on the action until the reader clicks inside.
    activeOverlay = overlay;
    section.append(overlay);
    return { panel, overlay };
  }

  function inviteToComment(id) {
    if (commentingDisabled) return;
    const heading = "Join the discussion";
    const { panel, overlay } = openPopup(heading, invitation(heading, { commentId: id }));
    panel.addEventListener("click", () => overlay.remove());
  }

  function reportComment(id) {
    const heading = "Report this comment?";
    const content = node("div", "", "gh-comment-report");
    const { overlay } = openPopup(heading, content);
    const error = node("p", "", "gh-comments-error");
    error.setAttribute("role", "alert");
    const actions = node("div");
    const submit = button("Report", send, "gh-report-submit");
    submit.setAttribute("aria-live", "polite");
    actions.append(
      submit,
      button("Cancel", () => overlay.remove()),
    );
    content.append(
      node("h3", heading),
      node("p", "Your request will be sent to the owner of this site."),
      error,
      actions,
    );

    async function send() {
      if (submit.dataset.progress) return;
      error.textContent = "";
      submit.dataset.progress = "sending";
      submit.replaceChildren(controlIcon("loading"), "Sending");
      // Ghost waits a second before dispatch. Keep focus on the same button.
      await new Promise((resolve) => setTimeout(resolve, 1000));
      if (!overlay.isConnected) return;
      try {
        await write(commentPath(id) + "report/", "POST");
        submit.dataset.progress = "sent";
        submit.replaceChildren(controlIcon("sent"), "Sent");
        setTimeout(() => overlay.remove(), 750);
      } catch (failure) {
        error.textContent = failure.message;
        delete submit.dataset.progress;
        submit.textContent = "Report";
      }
    }
  }

  let activeMenu;
  document.addEventListener(
    "click",
    (event) => {
      if (choices.isConnected && !sorting.contains(event.target)) showOptions(false);
      if (activeMenu && !activeMenu.wrapper.contains(event.target)) activeMenu.close();
    },
    true,
  );
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      activeOverlay?.remove();
      activeMenu?.close();
    }
  });
  window.addEventListener("resize", () => activeMenu?.position());

  function commentActions(row, actions, adminLink, canCopy = true) {
    const wrapper = node("div", "", "gh-comment-more");
    wrapper.dataset.testid = "more-button";
    const trigger = button("", toggle);
    trigger.append(controlIcon("more"));
    trigger.setAttribute("aria-label", "More actions");
    trigger.setAttribute("aria-expanded", "false");
    wrapper.append(trigger);

    function toggle() {
      if (activeMenu?.wrapper === wrapper) return activeMenu.close();
      activeMenu?.close();
      const menu = node("div", "", "gh-comment-menu");
      menu.dataset.testid = "comment-context-menu-inner";
      let timeout;
      function close() {
        clearTimeout(timeout);
        menu.remove();
        trigger.setAttribute("aria-expanded", "false");
        activeMenu = undefined;
      }
      function position() {
        const anchor = wrapper.getBoundingClientRect();
        const column = section.getBoundingClientRect();
        menu.classList.toggle("above", anchor.bottom + menu.offsetHeight > column.bottom);
        menu.style.left = Math.min(0, column.right - anchor.left - menu.offsetWidth) + "px";
      }
      const label = node("span", "Copy link");
      label.setAttribute("aria-live", "polite");
      const copy = button("", async () => {
        const link = new URL(location.href);
        link.search = "";
        link.hash = row.id;
        let copied = false;
        try {
          await navigator.clipboard.writeText(link.href);
          copied = true;
        } catch {
          // Leave the menu open for a retry if the browser refused the write.
        }
        if (!menu.isConnected) return;
        clearTimeout(timeout);
        label.textContent = copied ? "Link copied" : "Could not copy link";
        copy.replaceChildren(controlIcon(copied ? "check" : "link"), label);
        copy.classList.toggle("copied", copied);
        if (copied) timeout = setTimeout(close, 1000);
      });
      copy.dataset.testid = "copy-link-button";
      copy.append(controlIcon("link"), label);
      if (canCopy) menu.append(copy);
      if (adminLink) {
        menu.classList.add("gh-comment-staff-menu");
        const link = node("a");
        link.href = adminLink;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.dataset.testid = "view-in-admin-button";
        link.append(controlIcon("external"), node("span", "View in admin"));
        link.addEventListener("click", close);
        menu.append(link);
      }
      for (const [icon, text, run] of actions) {
        const item = button(text, () => {
          close();
          run(trigger);
        });
        item.dataset.testid = icon;
        if (icon === "delete") item.className = "gh-comment-delete";
        if (icon === "report") {
          const label = node("span", text);
          label.append(node("span", " comment", "gh-report-detail"));
          item.replaceChildren(label);
        }
        item.prepend(controlIcon(icon));
        menu.append(item);
      }
      activeMenu = { wrapper, close, position };
      trigger.setAttribute("aria-expanded", "true");
      wrapper.append(menu);
      position();
    }

    return wrapper;
  }

  // A staff session alone cannot post as a reader. Keep the role lookup out
  // of the shared article and staff account fields out of the discussion.
  let moderator;
  const adminComments = "/ghost/api/admin/comments/";
  async function staffPage(order) {
    const params = new URLSearchParams({ limit: "20", page: "1", order });
    const page = await request(
      `post/${encodeURIComponent(postId)}/?${params}`,
      "GET",
      undefined,
      adminComments,
    );
    return page.json();
  }

  async function checkModerator(firstPage) {
    try {
      const response = await fetch("/ghost/api/admin/users/me/?include=roles", {
        credentials: "same-origin",
        mode: "same-origin",
        redirect: "error",
        cache: "no-store",
      });
      if (!response.ok) return false;
      const { users } = await response.json();
      const allowed = users[0].roles.some(({ name }) =>
        ["Owner", "Administrator", "Super Editor"].includes(name),
      );
      if (!allowed) return false;
    } catch {
      return false;
    }
    // On a permalink Ghost reads the staff page but keeps the public rows for navigation.
    const bodies = new Map();
    try {
      const { comments, meta } = await staffPage(bestOrder);
      if (!initialCommentId) {
        // Public lists drop hidden replies with no visible descendants and
        // can move hidden pins. Use the staff rows and order together only
        // while both reads still cover the original, complete Best page.
        if (
          roots === firstPage &&
          !pendingSort &&
          !linkedId() &&
          !nextPage &&
          !meta.pagination.next &&
          comments.some(
            (question) =>
              question.status === "hidden" ||
              question.replies?.some((reply) => reply.status === "hidden"),
          )
        ) {
          const questions = comments.map(displayComment);
          list.replaceChildren(...questions.map(renderThread).filter(Boolean));
          roots = questions;
          // The invitation style follows the list. Its text uses the public count.
          if (!firstPage.length && commentTotal !== undefined) renderIntro(commentTotal);
          return bodies;
        }
        for (const root of comments) {
          if (root.status === "hidden") bodies.set(root.id, root.html);
          for (const reply of root.replies ?? []) {
            if (reply.status === "hidden") bodies.set(reply.id, reply.html);
          }
        }
      }
    } catch {
      // A failed browse does not change the role already established above.
    }
    return bodies;
  }

  // Match by object after the first render so a later public read cannot
  // inherit the body of an earlier comment with the same ID.
  const retainedComments = new WeakSet();

  // Keep staff-only member details and report counts out of the rendered thread.
  function displayComment(item) {
    const { id, html, created_at, edited_at, pinned, status, parent_id, in_reply_to_id } = item;
    const comment = {
      id,
      html,
      created_at,
      edited_at,
      pinned,
      status,
      parent_id,
      in_reply_to_id,
      member: { name: item.member?.name },
      count: { likes: item.count.likes },
    };
    if (status === "hidden") retainedComments.add(comment);
    if (item.replies) comment.replies = item.replies.map(displayComment);
    return comment;
  }

  async function moderateComment(id, status) {
    const path = commentPath(id);
    const result = await request(path, "PUT", { comments: [{ id, status }] }, adminComments);
    const [saved] = (await result.json()).comments;
    if (saved.id !== id || saved.status !== status)
      throw new Error("Unable to update this comment.");
    if (status === "hidden") return;
    const detail = await request(path, "GET", undefined, adminComments);
    const [current] = (await detail.json()).comments;
    if (current.id !== id || current.status !== status)
      throw new Error("Unable to reload this comment.");
    return current;
  }

  function pinLabel(unpin) {
    const label = unpin ? button("", unpin) : node("span");
    label.className = "gh-comment-pin";
    label.dataset.testid = "pinned-comment-label";
    label.append(controlIcon("pin"), node("span", "Pinned"));
    if (unpin) {
      label.setAttribute("aria-label", "Unpin comment");
      label.append(controlIcon("unpin"), node("span", "Unpin"));
    }
    return label;
  }

  function renderComment(comment, rootId, descendants) {
    const { id, count, status: visibility } = comment;
    const row = node("article", "", "gh-comment");
    row.id = `ghost-comments-${id}`;
    row.dataset.testid = "animated-comment";
    const retained = visibility === "hidden" && retainedComments.has(comment);
    if (visibility !== "published" && !retained) {
      const message =
        visibility === "hidden"
          ? "This comment has been hidden."
          : "This comment has been removed.";
      const hidden = node("header", "", "gh-comment-hidden");
      const placeholder = node("span", "", "gh-comment-avatar");
      placeholder.dataset.testid = "blank-avatar";
      placeholder.setAttribute("aria-hidden", "true");
      hidden.append(placeholder, node("p", message));
      row.append(hidden);
      if (descendants.childElementCount) {
        row.append(descendants);
        if (!member && !loadedPages && visibility === "hidden") {
          void moderator.then((bodies) => {
            if (!bodies || !row.isConnected) return;
            comment.html = bodies.get(id) ?? null;
            retainedComments.add(comment);
            row.replaceWith(renderComment(comment, rootId, descendants));
          });
        }
        return row;
      }
      return null;
    }

    const header = node("header");
    const name = comment.member?.name || "Member";
    const date = new Date(comment.created_at);
    const portrait = avatar(name);
    portrait.dataset.testid = "avatar-background";
    header.className = "gh-comment-byline";
    header.append(portrait, node("strong", name));
    if (!Number.isNaN(date.getTime())) {
      const time = node("time", timeLabel(date));
      time.dateTime = date.toISOString();
      const permalink = node("a");
      permalink.title = timestamp(date);
      permalink.href = `#${row.id}`;
      permalink.setAttribute("aria-label", `Link to ${name}’s comment`);
      permalink.append(node("span", "·"), time);
      header.append(permalink);
    }
    const badge = comment.pinned && pinLabel();
    if (badge) header.append(badge);
    if (comment.edited_at) header.append(node("span", "\u00a0(edited)", "gh-comment-edited"));
    const content = node("div", "", "gh-comment-content");
    content.dataset.testid = "comment-content";
    receiveMarkup(content, comment.html);
    const controls = node("div", "", "gh-comments-actions gh-comment-controls");
    const editor = node("div");
    const error = node("p", "", "gh-comments-error");
    error.setAttribute("role", "alert");
    const owns = Boolean(member) && comment.member?.uuid === member;
    let likes = count?.likes ?? 0;
    let vote = comment.liked ? "like" : comment.disliked ? "dislike" : null;
    const reply = button("Reply", () => (canComment ? openEditor(false) : inviteToComment(id)));
    reply.dataset.testid = "reply-button";
    if (canComment) reply.setAttribute("aria-expanded", "false");
    reply.prepend(controlIcon("reply"));
    if (retained) {
      row.classList.add("gh-comment-retained");
      controls.append(node("span", "Hidden for members", "gh-comment-hidden-label"));
    } else if (!commentingDisabled) {
      const like = button("", () => flipVote("like"));
      const dislike = button("", () => flipVote("dislike"));
      const likeCount = node("span");
      like.append(controlIcon("like"), likeCount);
      dislike.append(controlIcon("dislike"));
      like.dataset.testid = "like-button";
      dislike.dataset.testid = "dislike-button";
      const refreshVote = () => {
        like.setAttribute("aria-pressed", String(vote === "like"));
        dislike.setAttribute("aria-pressed", String(vote === "dislike"));
        like.setAttribute("aria-label", vote === "like" ? "Remove like" : "Like");
        dislike.setAttribute("aria-label", vote === "dislike" ? "Remove dislike" : "Dislike");
        likeCount.textContent = String(likes);
      };
      const flipVote = async (score) => {
        if (!canComment) return inviteToComment(id);
        const removing = vote === score;
        like.disabled = true;
        dislike.disabled = true;
        error.textContent = "";
        try {
          await write(commentPath(id) + score + "/", removing ? "DELETE" : "POST");
          if (vote === "like") likes--;
          else if (!removing && score === "like") likes++;
          vote = removing ? null : score;
          // Thread navigation can render this comment again without another read.
          comment.count = { ...comment.count, likes };
          comment.liked = vote === "like";
          comment.disliked = vote === "dislike";
          refreshVote();
        } catch (failure) {
          error.textContent = failure.message;
        } finally {
          like.disabled = false;
          dislike.disabled = false;
        }
      };
      refreshVote();
      controls.append(like, dislike, reply);
    } else {
      const likeCount = node("span", "", "gh-comment-likes");
      if (comment.liked) likeCount.classList.add("gh-comment-liked");
      likeCount.dataset.testid = "like-count";
      likeCount.setAttribute("aria-label", `${likes} likes`);
      likeCount.append(controlIcon("like"), String(likes));
      controls.append(likeCount);
    }

    let active;
    function openEditor(editing, restore = false) {
      if (active) {
        if (!editing && !active.editing) active.close();
        else active.input.focus();
        return;
      }
      const close = () => {
        // A pending edit may have been dismissed and replaced before the response.
        if (drafts.get(id) !== saved) return;
        drafts.delete(id);
        draft.remove();
        active = undefined;
        content.hidden = false;
        controls.hidden = false;
        if (!editing) reply.setAttribute("aria-expanded", "false");
      };
      const value = editing ? content.innerText.replace(/\n\n/g, "\n") : "";
      const saved = drafts.get(id) ?? {
        editing,
        value,
        original: value,
        markup: editing && editableMarkup(comment.html),
      };
      drafts.set(id, saved);
      const draft = editing
        ? composer("Edit this comment", {
            editing,
            value: saved.value,
            markup: saved.markup,
            original: saved.original,
            formatted: content.childElementCount > 1 || !!content.querySelector("a, blockquote"),
            close,
            save(text) {
              let html = comment.html;
              if (saved.markup) {
                html = editedHtml(saved.markup);
              } else if (text === saved.original + "\n") {
                // Keep links in the original paragraph when only the shortcut added a break.
                html = html.replace(/<\/p>$/, "<br></p>");
              } else if (text !== saved.original) {
                html = compose(text);
              }
              return write(commentPath(id), "PUT", { comments: [{ id, html }] });
            },
            replaceEditedComment(updated) {
              if (
                activeRead() ||
                !row.isConnected ||
                drafts.has(id) ||
                updated?.id !== id ||
                updated.status !== "published" ||
                typeof updated.html !== "string"
              )
                return false;
              if (id !== rootId) {
                // The question owns a flat list of replies. Keep the visible
                // children at their current depth when replacing one answer.
                const root = focusedId
                  ? threadFor(linkedId())?.root
                  : roots.find((item) => item.id === rootId && item.status === "published");
                if (
                  root?.id !== rootId ||
                  updated.parent_id !== rootId ||
                  updated.in_reply_to_id !== comment.in_reply_to_id
                )
                  return false;
                const index = root.replies.indexOf(comment);
                if (index < 0) return false;
                if (activeMenu && row.contains(activeMenu.wrapper)) activeMenu.close();
                row.replaceWith(renderComment(updated, rootId, descendants));
                root.replies[index] = updated;
                return true;
              }
              const index = roots.indexOf(comment);
              if (index < 0 || !Array.isArray(updated.replies)) return false;
              // Other readers may have revised their answers while the form was open.
              // Use the returned thread without restarting navigation to the link.
              if (activeMenu && row.contains(activeMenu.wrapper)) activeMenu.close();
              row.replaceWith(renderThread(updated));
              roots[index] = updated;
              return true;
            },
          })
        : composer("Reply to comment", {
            editing,
            value: saved.value,
            snippet: id === rootId ? undefined : replySnippet(content),
            close,
            async save(text) {
              const result = await addComment(
                compose(text),
                rootId,
                id === rootId ? undefined : id,
              );
              // A refresh during the replies read must not reopen an already
              // published draft as editable or reuse it for another reply.
              saved.posted = true;
              return result;
            },
          });
      content.hidden = editing;
      controls.hidden = editing;
      if (editing) editor.append(draft);
      else {
        reply.setAttribute("aria-expanded", "true");
        // A previous answer may have replaced this group since the row was created.
        row.querySelector(":scope > .gh-comment-replies").prepend(draft);
      }
      const input = draft.querySelector("textarea, [contenteditable]");
      active = { input, close, editing };
      if (saved.markup) saved.markup = input;
      else
        input.addEventListener("input", () => {
          saved.value = input.value;
        });
      if (!restore) {
        input.focus({ preventScroll: !editing });
        if (saved.markup) {
          const last = input.lastElementChild;
          document.getSelection().collapse(last, last.childNodes.length);
          // Chrome needs a line box after a final break for the caret to land
          // there. Keep this extra break after the caret and out of the PUT.
          if (last.lastChild?.nodeName === "BR") {
            const filler = node("br");
            filler.dataset.caret = "";
            last.append(filler);
          }
        } else if (editing) input.setSelectionRange(input.value.length, input.value.length);
        else revealReplyForm(draft);
      }
    }

    if (owns && !commentingDisabled) {
      const remove = (trigger) => {
        confirmAction(
          trigger,
          "Delete comment",
          "Are you sure you want to delete this comment?",
          "Delete comment",
          () => write(commentPath(id), "PUT", { comments: [{ id, status: "deleted" }] }),
          () => load(true, { focusId: row.id }),
        );
      };
      controls.append(
        commentActions(row, [
          ["edit", "Edit", () => openEditor(true)],
          ["delete", "Delete", remove],
        ]),
      );
    } else if (member && !owns) {
      controls.append(commentActions(row, [["report", "Report", () => reportComment(id)]]));
    } else if (!member) {
      void moderator.then((allowed) => {
        if (!allowed) return;
        const url = new URL("/ghost/#/comments/?id=is:" + encodeURIComponent(id), location.origin);
        async function toggleVisibility(trigger) {
          trigger.disabled = true;
          error.textContent = "";
          try {
            const status = retained ? "published" : "hidden";
            const current = await moderateComment(id, status);
            if (!row.isConnected) return;
            if (retained) {
              // Refresh display fields only. Staff email and permissions stay out of the thread.
              comment.html = current.html;
              comment.edited_at = current.edited_at;
              comment.count.likes = current.count.likes;
              retainedComments.delete(comment);
            } else retainedComments.add(comment);
            comment.status = status;
            row.replaceWith(renderComment(comment, rootId, descendants));
            if (typeof commentTotal === "number") updateCount(commentTotal + (retained ? 1 : -1));
          } catch (failure) {
            error.textContent = failure.message;
          } finally {
            trigger.disabled = false;
          }
        }
        const actions = retained
          ? [["show", "Show comment", toggleVisibility]]
          : [["hide", "Hide comment", toggleVisibility]];
        const canPin = !comment.parent_id && visibility !== "deleted";
        if (canPin) {
          actions.unshift(
            comment.pinned
              ? ["unpin", "Unpin comment", togglePin]
              : ["pin", "Pin comment", togglePin],
          );
        }
        const menu = commentActions(row, actions, url.href, !retained);
        const trigger = menu.querySelector("button");
        const unpin = canPin && badge && pinLabel(togglePin);
        if (unpin) badge.replaceWith(unpin);
        controls.append(menu);

        async function togglePin() {
          if (trigger.disabled) return;
          trigger.disabled = true;
          if (unpin) unpin.disabled = true;
          error.textContent = "";
          try {
            const pinned = !comment.pinned;
            const result = await request(
              commentPath(id),
              "PUT",
              { comments: [{ id, pinned }] },
              adminComments,
            );
            const [saved] = (await result.json()).comments;
            if (saved.id !== id || saved.pinned !== pinned)
              throw new Error("Unable to update this comment.");
            await load(true, { pages: 1, sortBy: order, afterPin: true });
          } catch (failure) {
            error.textContent = failure.message;
          } finally {
            trigger.disabled = false;
            if (unpin) unpin.disabled = false;
          }
        }
      });
    }
    const body = node("div", "", "gh-comment-body");
    if (!retained || comment.html) body.append(content);
    body.append(controls, error, editor);
    row.append(header, body, descendants);
    // A quick edit replaces the row while its original highlight is still active.
    if (activeHighlight?.id === row.id) activeHighlight.decorate(row);
    const saved = drafts.get(id);
    if (saved?.posted) drafts.delete(id);
    else if (saved?.editing && owns && !commentingDisabled) openEditor(true, true);
    else if (saved && canComment) openEditor(false, true);
    return row;
  }

  function renderThread(root) {
    return renderComment(root, root.id, renderReplies(root.id, root.replies));
  }

  const phone = window.matchMedia("(max-width: 479px)");
  const depthLimit = () => (phone.matches ? 3 : 4);
  let continuingTo;
  let focusedId;

  function threadLink(label, testId, id) {
    const link = node("a", label);
    link.dataset.testid = testId;
    link.href = id ? "#ghost-comments-" + id : "#ghost-comments";
    return link;
  }

  function renderReplies(rootId, answers, startId = rootId) {
    const replies = new Map((answers ?? []).map((reply) => [reply.id, reply]));
    const children = new Map();
    for (const reply of replies.values()) {
      const parent = replies.has(reply.in_reply_to_id) ? reply.in_reply_to_id : rootId;
      const peers = children.get(parent) ?? [];
      peers.push(reply);
      children.set(parent, peers);
    }
    function subtree(id, depth) {
      const group = node("div", "", "gh-comment-replies");
      const nested = children.get(id) ?? [];
      if (nested.length && depth === depthLimit()) {
        const next = nested[0].id;
        const link = threadLink("Read more replies ›", "continue-thread-button", next);
        link.className = "gh-comment-continue";
        link.addEventListener("click", (event) => {
          if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey)
            continuingTo = next;
        });
        group.append(link);
        return group;
      }
      for (const reply of nested) {
        const rendered = renderComment(reply, rootId, subtree(reply.id, depth + 1));
        if (rendered) group.append(rendered);
      }
      return group;
    }
    return subtree(startId, 0);
  }

  // The last visible reply becomes the parent of the next set of levels.
  // Resolve from the loaded article so history and ordinary links work too.
  function threadFor(id) {
    if (!id) return;
    const root = roots.find((item) => item.replies?.some((reply) => reply.id === id));
    if (!root) return;
    const replies = new Map(root.replies.map((reply) => [reply.id, reply]));
    const path = [];
    let current = replies.get(id);
    while (current) {
      path.push(current);
      replies.delete(current.id);
      current = replies.get(current.in_reply_to_id);
    }
    const limit = depthLimit();
    if (path.length <= limit) return;
    const depth = Math.floor((path.length - 1) / limit) * limit;
    return { root, parent: path[path.length - depth] };
  }

  function selectThread(id, redraw = false) {
    const thread = threadFor(id);
    if (!redraw && focusedId === thread?.parent.id) return;
    activeMenu?.close();
    focusedId = thread?.parent.id;
    intro.hidden = Boolean(thread);
    permalinkStatus.hidden = Boolean(thread);
    sort.hidden = Boolean(thread) || ((commentTotal ?? roots.length) <= 1 && !nextPage);
    more.hidden = Boolean(thread) || !nextPage;
    if (!thread) {
      list.replaceChildren(...roots.map(renderThread).filter(Boolean));
      return;
    }
    const { root, parent } = thread;
    const links = node("div", "", "gh-comment-navigation");
    const back = threadLink("← Back", "back-to-parent", parent.id);
    back.addEventListener("click", (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      history.pushState(null, "", back.href);
      void jumpToComment({ hashChange: true, backToParent: true });
    });
    links.append(back, threadLink("See full discussion", "see-full-discussion"));
    const group = renderReplies(root.id, root.replies, parent.id);
    list.replaceChildren(links, renderComment(parent, root.id, group));
  }

  let activeHighlight;
  function highlight(row) {
    const marks = [];
    function decorate(target) {
      for (const paragraph of target.querySelectorAll(
        ":scope > .gh-comment-body > .gh-comment-content p",
      )) {
        const mark = node("mark");
        mark.append(...paragraph.childNodes);
        paragraph.append(mark);
        marks.push(mark);
      }
    }
    const timeout = setTimeout(clear, 3000);
    function clear() {
      clearTimeout(timeout);
      for (const mark of marks) mark.replaceWith(...mark.childNodes);
      activeHighlight = undefined;
    }
    activeHighlight = { id: row.id, decorate, clear };
    decorate(row);
  }

  function centerComment(row, behavior) {
    const text = row.querySelector(":scope > .gh-comment-body > .gh-comment-content");
    (text ?? row).scrollIntoView({ block: "center", behavior });
  }

  let navigation = 0;
  let deferredHash;
  let unavailableOnArrival;
  const frameHeight = 400;
  const loadingHeight = 128 + 24;

  // Chrome restores the previous scroll position just after load. If the
  // first read is slow, don't undo a scroll made while waiting for it.
  const plainReload =
    canComment &&
    !location.hash &&
    history.scrollRestoration === "auto" &&
    performance.getEntriesByType("navigation")[0]?.type === "reload";
  let restoredY;
  if (plainReload) {
    window.addEventListener(
      "load",
      () =>
        requestAnimationFrame(() => {
          restoredY = scrollY;
        }),
      { once: true },
    );
  }

  function restoreDiscussionStart() {
    if (!plainReload || location.hash || document.readyState !== "complete") return;
    if (restoredY !== undefined && restoredY !== scrollY) return;
    // Only a scroll clamped to the end of the loading page needs correction.
    if (Math.abs(scrollY + innerHeight - document.documentElement.scrollHeight) >= 1) return;
    const bounds = section.getBoundingClientRect();
    if (bounds.top >= 0 || bounds.height !== frameHeight) return;
    // Ghost first reserves 400px, then shows the shorter loading indicator.
    // Without room for the frame above related reading the latter limits
    // restoration. When the frame fits, preserve its original position.
    const article = section.closest("article") ?? section;
    const space = article.getBoundingClientRect().bottom;
    const height = space >= frameHeight ? frameHeight : loadingHeight;
    if (space >= height)
      window.scrollBy({ top: bounds.top - (space - height), behavior: "instant" });
  }

  const linkedId = () => /^#ghost-comments-([\w-]+)$/.exec(location.hash)?.[1];
  const initialCommentId = linkedId();
  phone.addEventListener("change", () => {
    if (
      focusedId ||
      list.querySelector(".gh-comment-replies .gh-comment-replies .gh-comment-replies > *")
    )
      selectThread(linkedId(), true);
  });

  async function jumpToComment({
    savedId,
    hashChange = false,
    afterEdit = false,
    backToParent = false,
  } = {}) {
    const hash = location.hash;
    const id = linkedId();
    const read = activeRead();
    // Ghost mounts its fragment listener after loading the initial reply.
    // A visit to the discussion in the meantime doesn't cancel that reply
    // or start a competing scroll. A return still verifies the answer.
    if (hashChange && hash === "#ghost-comments" && read?.openingAnswer) return;
    let followingAnswer = hashChange && id && id === read?.openingAnswer;
    if (hashChange && !followingAnswer) loading.hidden = true;
    if (read?.openingAnswer && !followingAnswer) read.openingAnswer = undefined;
    // A newer jump can keep the same hash, for example when a comment saves.
    const current = ++navigation;
    deferredHash = undefined;
    activeHighlight?.clear();
    const superseded = () =>
      current !== navigation ||
      (location.hash !== hash && !(followingAnswer && location.hash === "#ghost-comments"));
    if (hashChange) unavailableOnArrival = undefined;
    const continuation = id && id === continuingTo;
    continuingTo = undefined;
    if (hashChange && focusedId && !hash) {
      // On browser Back, Chrome restores against Ghost's shorter frame before
      // it expands. Read the clamped scroll position before rebuilding the list.
      const top = scrollY;
      selectThread(id);
      window.scrollTo({ top, behavior: "instant" });
      return;
    }
    selectThread(id);
    if (continuation && focusedId) {
      section.scrollIntoView({ block: "start" });
      return;
    }
    if (backToParent) {
      const row = document.getElementById(hash.slice(1));
      if (row) centerComment(row, "instant");
      return;
    }
    if (hashChange && hash === "#ghost-comments") {
      section.scrollIntoView({ block: "start", behavior: "smooth" });
      return;
    }
    // Editing a loaded discussion doesn't follow the link again. A target
    // outside the refreshed pages still needs the separate lookup below.
    if (afterEdit && id && document.getElementById(hash.slice(1))) return;
    // Ghost keeps the notice separate from the selected comment. Opening a
    // missing link selects nothing. A later fragment can select a different row.
    const saved = savedId && document.getElementById("ghost-comments-" + savedId);
    if (saved) {
      if (!id || id === savedId || id === unavailableOnArrival) highlight(saved);
      centerComment(saved, "smooth");
      return;
    }
    if (!hashChange) {
      permalinkStatus.textContent = "";
      unavailableOnArrival = undefined;
    }
    if (!id) return;
    const initial = section.hasAttribute("aria-busy");
    if (initial) {
      // Chrome can restore the old scroll position after a fast first read.
      // Let the page finish loading and the initial frame reservation clear.
      if (document.readyState !== "complete") {
        await new Promise((resolve) => window.addEventListener("load", resolve, { once: true }));
      }
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      if (superseded()) return;
    }
    // On entry Ghost checks the target even if it appears on the first page.
    // Only select a published comment from this article's loaded pages.
    let target = initial ? null : document.getElementById(hash.slice(1));
    if (!target) {
      // On an open article, wait for the reader to load the destination.
      // A direct link can still share a page requested by an earlier jump.
      if (hashChange && nextPage && (!activeRead() || activeRead().manual)) {
        deferredHash = hash;
        return;
      }
      try {
        // Page reads are scoped to this article. A separately fetched thread
        // needs its article verified before we can insert it into the list.
        const usePages = initial || Boolean(nextPage);
        const result = await request(commentPath(id) + (usePages ? "" : "?include=post"));
        const [comment] = (await result.json()).comments;
        if (superseded()) return;
        if (usePages && comment.status === "published") {
          // Keep the surrounding threads in order and include these pages in later edits.
          const rootId = "ghost-comments-" + (comment.parent_id || id);
          while (nextPage && !focusedId && !document.getElementById(rootId)) {
            // A newer fragment may need the page an earlier jump is still fetching.
            if (initial && comment.parent_id) followingAnswer = true;
            const pending =
              activeRead()?.result ?? load(false, { openingAnswer: followingAnswer && id });
            if (!(await pending) || superseded()) return;
          }
          selectThread(id);
        } else if (!usePages) {
          if (comment.post?.id !== postId) return;
          // Request the default relations, including replies, after verifying the article.
          const thread = await request(commentPath(comment.parent_id || id));
          const [root] = (await thread.json()).comments;
          if (superseded()) return;
          if (!document.getElementById(`ghost-comments-${root.id}`)) {
            const row = renderThread(root);
            if (row) list.prepend(row);
          }
        }
        if (!initial || comment.status === "published")
          target = document.getElementById(hash.slice(1));
      } catch {
        if (superseded()) return;
      } finally {
        // A return to the same answer can resume from the shared page read first.
        // The active jump needs the full layout before it scrolls to the row.
        if (!superseded()) loading.hidden = true;
      }
    }
    // A placeholder retains its ID for the answers below it. Ghost only
    // navigates to that placeholder when changing fragments on the same page.
    const placeholder = target?.querySelector(":scope > .gh-comment-hidden");
    if (target && !placeholder) {
      highlight(target);
      // Retarget any motion already in progress instead of jumping mid-frame.
      centerComment(target, followingAnswer && hashChange ? "smooth" : "auto");
    } else if (hashChange && placeholder) {
      placeholder.scrollIntoView({ block: "center", behavior: "smooth" });
    } else {
      if (initial) unavailableOnArrival = id;
      permalinkStatus.textContent = "The linked comment is no longer available.";
      // Ghost scrolls to the discussion while its frame still has the loading
      // indicator (128px) and bottom inset (24px). Preserve an in-view reading
      // position on reload, correcting only the browser's pixel rounding at center.
      const top = section.getBoundingClientRect().top;
      if (initial && top < 64) {
        // Chrome clamps restoration first to Ghost's reserved 400px frame,
        // then to its shorter loader. If the loader fits, the full discussion
        // restores the first position. The frame ends at the article boundary.
        const article = section.closest("article") ?? section;
        const tail =
          document.documentElement.scrollHeight - scrollY - article.getBoundingClientRect().bottom;
        const space = innerHeight - tail;
        if (space - loadingHeight >= 64 && tail >= 64) {
          window.scrollBy(0, Math.min(0, top - (space - frameHeight)));
          return;
        }
      }
      const offset = top + (loadingHeight - window.innerHeight) / 2;
      const outside = top < 64 || top + loadingHeight > window.innerHeight - 64;
      if (outside || (initial && Math.abs(offset) < 2)) {
        window.scrollBy({ top: offset, behavior: "smooth" });
      }
    }
  }

  function activeRead() {
    return pendingSort ?? pendingLoad;
  }

  async function load(refresh = false, options = {}) {
    const { manual, sortBy } = options;
    while (activeRead()) {
      if (manual && pendingLoad?.repeat) {
        pendingLoad.repeat();
        return pendingLoad.result;
      }
      // A manual page and a sort can run together. Keep refreshes and
      // automatic link navigation serialized with the active discussion.
      if (sortBy && !pendingSort && pendingLoad.manual) break;
      if (manual && !pendingLoad) break;
      if (!refresh) return false;
      await activeRead().result;
    }
    if (!refresh && !nextPage) return false;
    const current = { manual, openingAnswer: options.openingAnswer };
    if (sortBy) pendingSort = current;
    else pendingLoad = current;
    current.result = readPages(refresh, options, current);
    try {
      return await current.result;
    } finally {
      if (pendingLoad === current) pendingLoad = null;
      if (pendingSort === current) pendingSort = null;
    }
  }

  function readPage(path, append) {
    const fetchPage = () => request(path).then((response) => response.json());
    if (!append) return fetchPage();
    // Each click requests the same page until one succeeds. Resolve the append
    // once so a late response cannot repeat rows or move the cursor backwards.
    return new Promise((resolve, reject) => {
      let outstanding = 0;
      append.repeat = () => {
        outstanding++;
        fetchPage().then(resolve, (error) => {
          if (--outstanding === 0) reject(error);
        });
      };
      append.repeat();
    });
  }

  async function readPages(
    refresh,
    { focusId, pages = Math.max(1, loadedPages), sortBy, savedId, afterEdit, afterPin, manual },
    current,
  ) {
    // Use one order throughout this read. Commit it only after the list succeeds.
    const requested = sortBy ?? order;
    // Appending a page preserves the count and composer. Only a deferred
    // fragment can start a jump here, never the link that requested the page.
    const appending = !refresh && loadedPages > 0;
    more.disabled = !manual && !sortBy;
    retry.hidden = true;
    status.textContent = sortBy || manual ? "" : "Loading comments…";
    if (sortBy) list.setAttribute("aria-busy", "true");
    try {
      const comments = [];
      let page = refresh ? 1 : nextPage;
      let pagination;
      let read = 0;
      const ids = new URLSearchParams({ ids: postId });
      const count =
        !sortBy &&
        !appending &&
        request(`counts/?${ids}`)
          .then((response) => response.json())
          .then((data) => data[postId])
          .catch(() => undefined);
      do {
        let data;
        if (sortBy && (await moderator)) {
          // A public sort would replace hidden questions with unpinned placeholders.
          // Pin and Unpin refresh twice. An explicit sort needs just one staff read.
          if (afterPin) {
            const [, latest] = await Promise.all([staffPage(requested), staffPage(requested)]);
            data = latest;
          } else data = await staffPage(requested);
          comments.push(...data.comments.map(displayComment));
        } else {
          const params = new URLSearchParams({ page: String(page), limit: "20", order: requested });
          data = await readPage(
            `post/${encodeURIComponent(postId)}/?${params}`,
            manual ? current : null,
          );
          comments.push(...data.comments);
        }
        pagination = data.meta.pagination;
        page = pagination.next;
        read++;
      } while (refresh && read < pages && page);
      // A successful sort replaces the old page boundary. A late append
      // must not put the previous order back under the new label.
      if (manual && pendingLoad !== current) return false;
      // Start the role check once per visit, independently of visible rows.
      if (!member && !loadedPages) moderator ??= checkModerator(comments);
      const rendered = comments.map(renderThread).filter(Boolean);
      if (!loadedPages && !refresh && page) restoreDiscussionStart();
      if (refresh) {
        activeMenu?.close();
        list.replaceChildren(...rendered);
      } else {
        for (const comment of rendered) {
          if (!document.getElementById(comment.id)) list.append(comment);
        }
      }
      roots = appending ? [...roots, ...comments] : comments;
      order = requested;
      nextPage = page;
      // Don't expose page one while the initial link still needs a later thread.
      // The first read must finish before that navigation can request another page.
      if (
        !loadedPages &&
        nextPage &&
        linkedId() &&
        !document.getElementById(location.hash.slice(1))
      )
        loading.hidden = false;
      loadedPages = refresh ? read : loadedPages + read;
      if (!sortBy && !appending) updateCount(await count);
      more.hidden = !nextPage;
      if (focusedId) selectThread(linkedId(), true);
      if (nextPage) {
        const remaining = pagination.total - pagination.page * pagination.limit;
        moreLabel.textContent = `Load more (${remaining.toLocaleString("en-US")})`;
      }
      status.textContent = "";
      retry.hidden = true;
      if (refresh) deferredHash = undefined;
      if (focusId) {
        // Restore focus after deletion without making ordinary fragment
        // navigation focus and outline the whole comment.
        const destination = document.getElementById(focusId) ?? title;
        destination.tabIndex = -1;
        destination.addEventListener("blur", () => destination.removeAttribute("tabindex"), {
          once: true,
        });
        destination.focus({ preventScroll: true });
      } else if (sortBy) {
        pendingLoad = null;
        // Sorting replaces the list without following the address again.
        // A lookup for the previous order must not pull in another page.
        navigation++;
        activeHighlight?.clear();
      } else if (!appending) void jumpToComment({ savedId, afterEdit });
      else if (deferredHash === location.hash && document.getElementById(deferredHash.slice(1))) {
        void jumpToComment({ hashChange: true });
      }
      return true;
    } catch (error) {
      if (manual && pendingLoad !== current) return false;
      loading.hidden = true;
      status.textContent = error.message;
      retry.hidden = false;
      return false;
    } finally {
      if (sortBy) list.removeAttribute("aria-busy");
      if (!manual) more.disabled = false;
    }
  }

  window.addEventListener("hashchange", () => {
    activeOverlay?.remove();
    void jumpToComment({ hashChange: true });
  });
  section.setAttribute("aria-busy", "true");
  void load().finally(() => section.removeAttribute("aria-busy"));
}

const commentsSection = document.querySelector(".gh-comments[data-post-id]");
if (commentsSection) discussion(commentsSection);
