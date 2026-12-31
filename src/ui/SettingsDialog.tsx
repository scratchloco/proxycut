import { useEffect, useRef, useState, type ReactNode } from "react";
import { PanelDialog } from "./PanelDialog";

export type SettingsTopicId = "format" | "measurements" | "test-sheet" | "card-back" | "upscaler" | "theme" | "backup";

export interface SettingsTopic {
  id: SettingsTopicId;
  title: string;
  /** What is chosen now, shown beside the title in the list. */
  value?: string;
  /** Something on this page does not work and has to be fixed. */
  needsFixing?: boolean;
  content: ReactNode;
}

interface SettingsDialogProps {
  topics: readonly SettingsTopic[];
  /** The page to open on. Null opens the list of topics. */
  startAt: SettingsTopicId | null;
  message: string;
  onClose: () => void;
}

/** A list of topics. Choosing one slides in a page with its settings, and Back returns to the list. */
export function SettingsDialog({ topics, startAt, message, onClose }: SettingsDialogProps) {
  const [openId, setOpenId] = useState(startAt);
  /** Which way the page slides. Nothing slides when the dialog opens. */
  const [slide, setSlide] = useState<"forward" | "back" | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const lastId = useRef<SettingsTopicId | null>(null);
  const topic = topics.find(({ id }) => id === openId);

  useEffect(() => {
    // The Back button is gone, so focus returns to the topic that was open.
    if (!openId && lastId.current) list.current?.querySelector<HTMLElement>(`[data-topic="${lastId.current}"]`)?.focus();
    lastId.current = openId;
  }, [openId]);

  const goTo = (id: SettingsTopicId | null): void => {
    setSlide(id ? "forward" : "back");
    setOpenId(id);
  };

  return (
    <PanelDialog
      title="Settings"
      message={message}
      onClose={onClose}
      {...(topic && { page: { title: topic.title, onBack: () => goTo(null) } })}
    >
      <div key={topic?.id ?? "list"} className="settings-page" data-slide={slide ?? undefined}>
        {topic ? (
          <div className="settings-section">{topic.content}</div>
        ) : (
          <ul ref={list} className="settings-topics">
            {topics.map(({ id, title, value, needsFixing }) => (
              <li key={id}>
                <button type="button" data-topic={id} onClick={() => goTo(id)}>
                  <span className="settings-topic-title">{title}</span>{" "}
                  {needsFixing ? <span className="error">Needs fixing</span> : value && <span className="hint">{value}</span>}
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M9 5l7 7-7 7" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </PanelDialog>
  );
}
