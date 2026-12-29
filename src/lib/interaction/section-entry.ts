import type { Dictionary } from "@/lib/i18n/en";

export type EntryFrameShape =
  | "dashboard"
  | "classes"
  | "assignments"
  | "list"
  | "reading"
  | "writing"
  | "speaking"
  | "grammar"
  | "vocabulary"
  | "progress"
  | "mocks"
  | "management"
  | "simple";

export type EntryFrameModel = {
  title: string;
  subtitle?: string;
  shape: EntryFrameShape;
  tabs?: string[];
};

export type EntryFrames = Record<string, EntryFrameModel>;

/** Stable, localized destination identity. No data access is performed here. */
export function sectionEntryFrames(dict: Dictionary): EntryFrames {
  return {
    dashboard: { title: dict.nav.dashboard, shape: "dashboard" },
    coach: { title: dict.coach.dashboardTitle, shape: "simple" },
    notifications: { title: dict.notifications.title, shape: "simple" },
    "live-classes": { title: dict.liveClasses.title, shape: "classes" },
    assignments: { title: dict.assignments.title, shape: "assignments" },
    listening: { title: dict.listening.practiceTitle, shape: "list" },
    "video-lessons": { title: dict.videoLessons.title, shape: "list" },
    reading: { title: dict.readingHub.title, shape: "reading" },
    writing: { title: dict.writing.practiceTitle, shape: "writing" },
    speaking: { title: dict.speaking.title, shape: "speaking" },
    grammar: { title: dict.grammar.title, shape: "grammar" },
    vocabulary: { title: dict.vocabulary.title, shape: "vocabulary" },
    progress: { title: dict.nav.progress, shape: "progress" },
    mocks: { title: dict.nav.mockTests, shape: "mocks" },
    support: { title: dict.support.title, shape: "simple" },
    management: { title: dict.management.title, shape: "management" },
    other: { title: dict.shell.management, shape: "simple" },
  };
}
