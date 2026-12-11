import { createSignal, For, Show } from "solid-js";
import { messageText, type Anchor, type Box, type Thread } from "@tidewall/board";

export interface PlacedThread {
  readonly number: number;
  readonly thread: Thread;
  readonly anchor: Anchor;
}

const STATE_LABELS: Record<Anchor["state"], string | null> = {
  intact: null,
  moved: "Shapes moved",
  "partly-erased": "Some shapes erased",
  erased: "Shapes erased",
};

export function needsLook(placed: PlacedThread): boolean {
  return !placed.thread.resolved && placed.anchor.state !== "intact";
}

/** Numbered pins on the board, plus the outline of the selected thread's region. */
export function ThreadPins(props: {
  threads: readonly PlacedThread[];
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const selectedBox = () => props.threads.find((p) => p.thread.id === props.selected)?.anchor.box;
  return (
    <div class="pins">
      <Show when={selectedBox()}>
        {(box) => (
          <div
            class="region-outline"
            style={{
              transform: `translate(${box().x}px, ${box().y}px)`,
              width: `${box().width}px`,
              height: `${box().height}px`,
            }}
          />
        )}
      </Show>
      <For each={props.threads.filter((p) => !p.thread.resolved)}>
        {(placed) => (
          <button
            type="button"
            class="pin"
            classList={{ alert: needsLook(placed), selected: placed.thread.id === props.selected }}
            // left/top rather than a transform, so the wiggle rotates the pin in place.
            style={{
              left: `${placed.anchor.box.x + placed.anchor.box.width - 14}px`,
              top: `${placed.anchor.box.y - 14}px`,
            }}
            aria-label={`Thread ${placed.number}: ${placed.thread.messages[0]?.text ?? ""}`}
            onClick={() => props.onSelect(placed.thread.id)}
          >
            {placed.number}
          </button>
        )}
      </For>
    </div>
  );
}

function ReplyForm(props: {
  label: string;
  submitLabel: string;
  onSubmit: (text: string) => void;
  onCancel?: () => void;
}) {
  const [text, setText] = createSignal("");
  const valid = () => messageText.safeParse(text()).success;
  return (
    <form
      class="reply"
      onSubmit={(event) => {
        event.preventDefault();
        if (!valid()) return;
        props.onSubmit(text().trim());
        setText("");
      }}
    >
      <label>
        <span class="visually-hidden">{props.label}</span>
        <textarea
          rows="2"
          maxLength={2000}
          placeholder={props.label}
          value={text()}
          onInput={(event) => setText(event.currentTarget.value)}
        />
      </label>
      <div class="reply-actions">
        <Show when={props.onCancel}>
          {(cancel) => (
            <button type="button" class="chunky small" onClick={() => cancel()()}>
              Cancel
            </button>
          )}
        </Show>
        <button type="submit" class="chunky small accent" disabled={!valid()}>
          {props.submitLabel}
        </button>
      </div>
    </form>
  );
}

export function ThreadPanel(props: {
  threads: readonly PlacedThread[];
  selected: string | null;
  draft: Box | null;
  readOnly: boolean;
  onSelect: (id: string | null) => void;
  onCreate: (text: string) => void;
  onCancelDraft: () => void;
  onReply: (id: string, text: string) => void;
  onResolve: (id: string, resolved: boolean) => void;
}) {
  const attention = () => props.threads.filter(needsLook);
  const rest = () => props.threads.filter((p) => !needsLook(p));

  const ThreadCard = (cardProps: { placed: PlacedThread }) => {
    const thread = () => cardProps.placed.thread;
    const open = () => props.selected === thread().id;
    const stateLabel = () => STATE_LABELS[cardProps.placed.anchor.state];
    return (
      <li
        class="thread"
        classList={{ open: open(), resolved: thread().resolved }}
        data-testid="thread"
      >
        <button
          type="button"
          class="thread-head"
          aria-expanded={open()}
          onClick={() => props.onSelect(open() ? null : thread().id)}
        >
          <span class="thread-number">{cardProps.placed.number}</span>
          <span class="thread-preview">{thread().messages[0]?.text}</span>
          <Show when={stateLabel()}>
            {(label) => (
              <span class="chip" data-testid="anchor-state">
                {label()}
              </span>
            )}
          </Show>
        </button>
        <Show when={open()}>
          <ol class="messages">
            <For each={thread().messages}>
              {(message) => (
                <li>
                  <strong>{message.author}</strong> {message.text}
                </li>
              )}
            </For>
          </ol>
          <Show when={!props.readOnly}>
            <ReplyForm
              label="Reply"
              submitLabel="Reply"
              onSubmit={(text) => props.onReply(thread().id, text)}
            />
            <button
              type="button"
              class="chunky small"
              onClick={() => props.onResolve(thread().id, !thread().resolved)}
            >
              {thread().resolved ? "Reopen" : "Resolve"}
            </button>
          </Show>
        </Show>
      </li>
    );
  };

  return (
    <aside class="thread-panel" aria-label="Threads">
      <h2>Threads</h2>
      <Show when={props.draft !== null && !props.readOnly}>
        <ReplyForm
          label="Start a thread about this area"
          submitLabel="Pin thread"
          onSubmit={props.onCreate}
          onCancel={props.onCancelDraft}
        />
      </Show>
      <Show when={attention().length > 0}>
        <h3>Needs a look</h3>
        <ul class="threads">
          <For each={attention()}>{(placed) => <ThreadCard placed={placed} />}</For>
        </ul>
      </Show>
      <Show when={rest().length > 0}>
        <h3>All threads</h3>
        <ul class="threads">
          <For each={rest()}>{(placed) => <ThreadCard placed={placed} />}</For>
        </ul>
      </Show>
      <Show when={props.threads.length === 0 && props.draft === null}>
        <p class="hint">Pick Comment and drag over part of the board to start a thread there.</p>
      </Show>
    </aside>
  );
}
