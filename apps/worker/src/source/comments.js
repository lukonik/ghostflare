function discussion(section) {
  const { postId, member, paid, commentsMode, publication, disabled } = section.dataset;
  const paidOnly = commentsMode === "paid";
  const commentingDisabled = disabled === "true";
  const canComment = Boolean(member) && (!paidOnly || paid === "true") && !commentingDisabled;
  const base = "/members/api/comments/";
  const title = section.querySelector("h2");
  let roots = [];
  let nextPage = 1;
  let pendingLoad;
  let loadedPages = 0;
  let writing = false;
  const bestOrder = "count__net_score desc, created_at desc";
  let order = bestOrder;
  let formNumber = 0;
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
      "stroke-width": "1.75",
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
    const minutes = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60000));
    if (minutes < 1) return "Just now";
    const relative = new Intl.RelativeTimeFormat(undefined, { numeric: "auto", style: "long" });
    if (minutes < 60) return relative.format(-minutes, "minute");
    if (minutes < 1440) return relative.format(-Math.floor(minutes / 60), "hour");
    if (minutes < 10080) return relative.format(-Math.floor(minutes / 1440), "day");
    return date.toLocaleDateString(undefined, { dateStyle: "medium" });
  }

  function portal(action, label, className) {
    return button(
      label,
      () => {
        location.hash = `#/portal/${action}`;
      },
      className,
    );
  }

  async function request(path, method = "GET", body) {
    const headers = { Accept: "application/json" };
    if (member && method !== "GET") headers["X-Ghostflare-Member"] = member;
    if (body) headers["Content-Type"] = "application/json";
    const response = await fetch(base + path, {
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
              element.href = url.href;
              element.rel = "ugc nofollow noopener noreferrer";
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

  function compose(text) {
    const paragraph = node("p");
    const lines = text.split("\n");
    for (const [index, line] of lines.entries()) {
      if (index) paragraph.append(node("br"));
      paragraph.append(line);
    }
    return paragraph.outerHTML;
  }

  async function write(path, method, body) {
    if (writing) throw new Error("Wait for the current action to finish.");
    writing = true;
    try {
      const response = await request(path, method, body);
      await response.text();
    } finally {
      writing = false;
    }
  }

  function form({ label, submitText, placeholder, value = "", save, cancel, afterSave }) {
    const element = node("form", "", "gh-comments-form");
    const name = node("label", label, "gh-comments-label");
    const input = node("textarea");
    input.id = `comment-editor-${++formNumber}`;
    name.htmlFor = input.id;
    input.required = true;
    input.rows = 3;
    input.value = value;
    input.placeholder = placeholder ?? "";
    input.dataset.testid = "editor";
    const error = node("p", "", "gh-comments-error");
    error.setAttribute("role", "alert");
    const submit = button(submitText, null, "gh-button");
    submit.type = "submit";
    submit.dataset.testid = "submit-form-button";
    const controls = node("div", "", "gh-comments-actions");
    const close = cancel ? button("Cancel", cancel) : null;
    if (close) controls.append(close);
    controls.append(submit);
    element.append(name, input, error, controls);
    element.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (submit.disabled) return;
      if (!input.value.trim()) {
        error.textContent = "Enter a comment before submitting.";
        input.focus();
        return;
      }
      submit.disabled = true;
      input.readOnly = true;
      if (close) close.disabled = true;
      error.textContent = "";
      try {
        await save(compose(input.value.trim()), input.value.trim());
        input.value = "";
        await afterSave?.();
      } catch (failure) {
        error.textContent = failure.message;
      } finally {
        submit.disabled = false;
        input.readOnly = false;
        if (close) close.disabled = false;
      }
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.isComposing) {
        event.preventDefault();
        element.requestSubmit();
      }
      if (event.key === "Escape" && !submit.disabled) {
        if (cancel) cancel();
        else input.blur();
      }
    });
    return element;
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

  const intro = node("div");
  const commentCount = node("span", "", "gh-comments-muted");
  commentCount.dataset.testid = "count";
  title.after(commentCount);
  const status = node("p", "", "gh-comments-status");
  status.setAttribute("role", "status");
  const permalinkStatus = node("p", "", "gh-comments-status");
  permalinkStatus.setAttribute("role", "status");
  const list = node("div");
  const sort = node("label", "Sort by ", "gh-comments-sort");
  const select = node("select");
  for (const [value, label] of [
    [bestOrder, "Best"],
    ["created_at desc", "Newest"],
    ["created_at asc", "Oldest"],
  ]) {
    select.append(new Option(label, value));
  }
  select.addEventListener("change", async () => {
    const previous = order;
    order = select.value;
    if (!(await load(true, undefined, 1))) {
      order = previous;
      select.value = previous;
    }
  });
  sort.append(select);
  sort.hidden = true;

  const more = button("Show more comments", () => void load(), "gh-comments-more");
  more.dataset.testid = "pagination-component";
  more.hidden = true;
  const retry = button("Retry", () => void load(true), "gh-comments-more");
  retry.hidden = true;
  section.append(intro, sort, status, retry, permalinkStatus, list, more);

  function addComment(html, parent, replyTo) {
    return write("", "POST", {
      comments: [
        { post_id: postId, status: "published", html, parent_id: parent, in_reply_to_id: replyTo },
      ],
    });
  }

  function composer(placeholder) {
    const element = node("form", "", "gh-comment-composer");
    element.dataset.testid = "main-form";
    const name = section.dataset.name || "Anonymous";
    const portrait = avatar(name);
    portrait.dataset.testid = "avatar-background";
    const header = node("div", "", "gh-composer-header");
    header.dataset.testid = "form-header";
    header.append(
      node("strong", name),
      node("span", section.dataset.expertise || "Add your expertise"),
    );

    const field = node("div", "", "gh-composer-field");
    field.dataset.testid = "form-editor";
    const input = node("textarea");
    input.dataset.testid = "editor";
    input.setAttribute("aria-label", "Comment");
    input.rows = 1;
    input.placeholder = placeholder;
    const submit = button("", null, "gh-composer-submit");
    submit.type = "submit";
    submit.disabled = true;
    submit.dataset.testid = "submit-form-button";
    const spinner = node("span", "", "gh-composer-spinner");
    spinner.dataset.testid = "button-spinner";
    spinner.hidden = true;
    submit.append(spinner, node("span", "Add comment"), node("span", "Comment"));
    const error = node("p", "", "gh-comments-error");
    error.setAttribute("role", "alert");
    field.append(input, submit);
    element.append(portrait, header, field, error);

    function update() {
      submit.disabled = !input.value;
      input.style.height = "auto";
      input.style.height = input.scrollHeight + "px";
    }
    input.addEventListener("input", update);
    portrait.addEventListener("click", () => input.focus());
    field.addEventListener("click", (event) => {
      if (event.target === field) input.focus();
    });
    input.addEventListener("keydown", (event) => {
      if (event.isComposing || input.readOnly) return;
      if (event.key === "Escape") input.blur();
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        // Ghost's hard-break extension runs before the window submit shortcut.
        input.setRangeText("\n", input.selectionStart, input.selectionEnd, "end");
        update();
        input.blur();
        element.requestSubmit();
      }
    });
    element.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (input.readOnly || !input.value) return;
      error.textContent = "";
      input.readOnly = true;
      spinner.hidden = false;
      element.setAttribute("aria-busy", "true");
      try {
        await addComment(compose(input.value));
        input.value = "";
        update();
        input.blur();
        await load(true);
      } catch (failure) {
        error.textContent = failure.message;
      } finally {
        input.readOnly = false;
        spinner.hidden = true;
        element.removeAttribute("aria-busy");
      }
    });
    return element;
  }

  function renderIntro(total) {
    const count = canComment ? roots.length : (total ?? roots.length);
    const heading = count ? "Join the discussion" : "Start the conversation";
    if (commentingDisabled) {
      const notice = node("div", "", "gh-comments-cta");
      notice.dataset.testid = "commenting-disabled-box";
      notice.append(
        node("h3", "Commenting disabled"),
        node("p", "You can't post comments in this publication."),
      );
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
    const cta = node("div", "", "gh-comments-invite");
    cta.dataset.testid = "cta-box";
    const headingNode = node("h3", heading);
    if (!roots.length) headingNode.className = "gh-comments-first";
    const explain = node("p", `Become a ${paidOnly ? "paid " : ""}member of `);
    explain.append(node("strong", publication), " to start commenting.");
    const signUp = member
      ? portal("account/plans", "Upgrade now", "gh-comments-join")
      : portal("signup", "Sign up now", "gh-comments-join");
    signUp.dataset.testid = "signup-button";
    cta.append(headingNode, explain, signUp);
    if (!member) {
      const signIn = node("p", "Already a member?");
      const signInButton = portal("signin", "Sign in", "gh-comments-signin");
      signInButton.dataset.testid = "signin-button";
      signIn.append(signInButton);
      cta.append(signIn);
    }
    intro.replaceChildren(cta);
  }

  function focusJoin() {
    intro.querySelector(".gh-comments-join")?.focus();
  }

  function renderComment(comment, rootId, descendants) {
    const { id, count, status: visibility } = comment;
    const row = node("article", "", "gh-comment");
    row.id = `ghost-comments-${id}`;
    row.tabIndex = -1;
    row.dataset.testid = "animated-comment";
    if (visibility !== "published") {
      const message =
        visibility === "hidden"
          ? "This comment has been hidden."
          : "This comment has been removed.";
      const hidden = node("header", "", "gh-comment-hidden");
      const placeholder = node("span", "", "gh-comment-avatar");
      placeholder.setAttribute("aria-hidden", "true");
      hidden.append(placeholder, node("p", message, "gh-comments-muted"));
      row.append(hidden);
      if (descendants.childElementCount) {
        row.append(descendants);
        return row;
      }
      return null;
    }

    const header = node("header");
    const name = comment.member?.name || "Member";
    const date = new Date(comment.created_at);
    header.append(avatar(name), node("strong", name));
    if (!Number.isNaN(date.getTime())) {
      const time = node("time", timeLabel(date));
      time.dateTime = date.toISOString();
      time.title = date.toLocaleString();
      const permalink = node("a");
      permalink.href = `#${row.id}`;
      permalink.setAttribute("aria-label", `Link to ${name}’s comment`);
      permalink.append(time);
      header.append(permalink);
    }
    if (comment.pinned) header.append(node("span", "Pinned", "gh-comments-muted"));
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
    const reply = button("Reply", () => (canComment ? openEditor(reply, false) : focusJoin()));
    reply.dataset.testid = "reply-button";
    reply.prepend(controlIcon("reply"));
    const edit = button("Edit", () => openEditor(edit, true));
    edit.dataset.testid = "edit";
    if (!commentingDisabled) {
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
        const removing = vote === score;
        if (!removing && !canComment) return focusJoin();
        like.disabled = true;
        dislike.disabled = true;
        error.textContent = "";
        try {
          await write(commentPath(id) + score + "/", removing ? "DELETE" : "POST");
          if (vote === "like") likes--;
          else if (!removing && score === "like") likes++;
          vote = removing ? null : score;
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
      const likeCount = node("span", "", "gh-comments-muted");
      likeCount.dataset.testid = "like-count";
      likeCount.setAttribute("aria-label", `${likes} likes`);
      likeCount.append(controlIcon("like"), String(likes));
      controls.append(likeCount);
    }

    function openEditor(trigger, editing, restore = false) {
      const existing = editor.querySelector("textarea");
      if (existing) {
        existing.focus();
        return;
      }
      const close = () => {
        drafts.delete(id);
        editor.replaceChildren();
        content.hidden = false;
        trigger.focus();
      };
      const value = editing ? content.innerText.trim().replace(/\n\n/g, "\n") : "";
      const saved = drafts.get(id) ?? { editing, value, original: value };
      drafts.set(id, saved);
      const draft = form({
        label: editing ? "Edit comment" : "Reply",
        submitText: editing ? "Save changes" : "Add reply",
        value: saved.value,
        save: editing
          ? (html, text) =>
              write(commentPath(id), "PUT", {
                comments: [{ id, html: text === saved.original ? comment.html : html }],
              })
          : (html) => addComment(html, rootId, id === rootId ? undefined : id),
        cancel: close,
        afterSave: () => {
          close();
          return load(true, row.id);
        },
      });
      draft.dataset.testid = editing ? "form" : "reply-form";
      content.hidden = editing;
      editor.append(draft);
      const input = draft.querySelector("textarea");
      input.addEventListener("input", () => {
        saved.value = input.value;
      });
      if (!restore) input.focus();
    }

    if (owns && !commentingDisabled) {
      const remove = button("Delete", () => {
        confirmAction(
          remove,
          "Delete comment",
          "Are you sure you want to delete this comment?",
          "Delete comment",
          () => write(commentPath(id), "PUT", { comments: [{ id, status: "deleted" }] }),
          () => load(true, row.id),
        );
      });
      remove.dataset.testid = "delete";
      controls.append(edit, remove);
    } else if (member && !owns) {
      const report = button("Report", () => {
        confirmAction(
          report,
          "Report comment",
          "Send this comment to the publication for review?",
          "Report comment",
          () => write(commentPath(id) + "report/", "POST"),
          () => {
            error.textContent = "Comment reported.";
          },
        );
      });
      controls.append(report);
    }
    const body = node("div", "", "gh-comment-body");
    body.append(content, controls, error, editor);
    row.append(header, body, descendants);
    const saved = drafts.get(id);
    if (saved?.editing && owns && !commentingDisabled) openEditor(edit, true, true);
    else if (saved && canComment) openEditor(reply, false, true);
    return row;
  }

  function renderThread(root) {
    const replies = new Map((root.replies ?? []).map((reply) => [reply.id, reply]));
    const children = new Map();
    for (const reply of replies.values()) {
      const parent = replies.has(reply.in_reply_to_id) ? reply.in_reply_to_id : root.id;
      const peers = children.get(parent) ?? [];
      peers.push(reply);
      children.set(parent, peers);
    }
    function subtree(comment) {
      const group = node("div", "", "gh-comment-replies");
      for (const reply of children.get(comment.id) ?? []) {
        const rendered = subtree(reply);
        if (rendered) group.append(rendered);
      }
      return renderComment(comment, root.id, group);
    }
    return subtree(root);
  }

  async function jumpToComment() {
    const hash = location.hash;
    permalinkStatus.textContent = "";
    const id = /^#ghost-comments-([\w-]+)$/.exec(hash)?.[1];
    if (!id) return;
    let target = document.getElementById(hash.slice(1));
    if (!target) {
      try {
        const result = await request(commentPath(id) + "?include=post");
        const [comment] = (await result.json()).comments;
        if (comment.post?.id !== postId || location.hash !== hash) return;
        // Request the default relations, including replies, after verifying the article.
        const thread = await request(commentPath(comment.parent_id || id));
        const [root] = (await thread.json()).comments;
        if (location.hash !== hash) return;
        if (!document.getElementById(`ghost-comments-${root.id}`)) {
          const row = renderThread(root);
          if (row) list.prepend(row);
        }
        target = document.getElementById(hash.slice(1));
      } catch {
        if (location.hash !== hash) return;
      }
    }
    if (target) target.scrollIntoView({ block: "center" });
    else permalinkStatus.textContent = "The linked comment is no longer available.";
  }

  async function load(refresh = false, focusId, pages = Math.max(1, loadedPages)) {
    while (pendingLoad) {
      if (!refresh) return false;
      await pendingLoad;
    }
    if (!refresh && !nextPage) return false;
    pendingLoad = readPages(refresh, focusId, pages);
    try {
      return await pendingLoad;
    } finally {
      pendingLoad = null;
    }
  }

  async function readPages(refresh, focusId, pages) {
    select.disabled = true;
    more.disabled = true;
    retry.hidden = true;
    status.textContent = "Loading comments…";
    try {
      const comments = [];
      let page = refresh ? 1 : nextPage;
      let read = 0;
      const ids = new URLSearchParams({ ids: postId });
      const count = request(`counts/?${ids}`)
        .then((response) => response.json())
        .then((data) => data[postId])
        .catch(() => undefined);
      do {
        const params = new URLSearchParams({ page: String(page), limit: "20", order });
        const response = await request(`post/${encodeURIComponent(postId)}/?${params}`);
        const data = await response.json();
        comments.push(...data.comments);
        page = data.meta.pagination.next;
        read++;
      } while (refresh && read < pages && page);
      const rendered = comments.map(renderThread).filter(Boolean);
      if (refresh) list.replaceChildren(...rendered);
      else {
        for (const comment of rendered) {
          if (!document.getElementById(comment.id)) list.append(comment);
        }
      }
      roots = refresh ? comments : [...roots, ...comments];
      nextPage = page;
      loadedPages = refresh ? read : loadedPages + read;
      const total = await count;
      commentCount.textContent =
        typeof total === "number" ? `${total} ${total === 1 ? "comment" : "comments"}` : "";
      sort.hidden = (total ?? roots.length) <= 1 && !nextPage;
      more.hidden = !nextPage;
      renderIntro(total);
      status.textContent = "";
      if (focusId) (document.getElementById(focusId) ?? title).focus({ preventScroll: true });
      else void jumpToComment();
      return true;
    } catch (error) {
      status.textContent = error.message;
      retry.hidden = false;
      return false;
    } finally {
      select.disabled = false;
      more.disabled = false;
    }
  }

  title.tabIndex = -1;
  window.addEventListener("hashchange", jumpToComment);
  void load();
}

const commentsSection = document.querySelector(".gh-comments[data-post-id]");
if (commentsSection) discussion(commentsSection);
