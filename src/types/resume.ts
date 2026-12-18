export type FontFamilyId = "helvetica" | "inter" | "georgia" | "garamond" | "mono";
export type PaperSize = "letter" | "a4";
export type ResumeTheme = "classic-mono" | "slate-accent" | "editorial-serif" | "minimal-left";
export type SectionKind = "text" | "skills" | "entries";

export interface ContactItem {
  id: string;
  label: string;
  href?: string;
}

export interface ResumeHeader {
  fullName: string;
  headline: string;
  alignment: "center" | "left";
  contactRows: ContactItem[][];
}

export interface SkillRow {
  id: string;
  label: string;
  value: string;
}

export interface BulletItem {
  id: string;
  text: string;
}

export interface ResumeEntry {
  id: string;
  title: string;
  titleUrl?: string;
  rightTop: string;
  rightTopUrl?: string;
  subtitle: string;
  subtitleRight?: string;
  subtitleRightUrl?: string;
  bullets: BulletItem[];
}

export interface ResumeSection {
  id: string;
  title: string;
  kind: SectionKind;
  visible: boolean;
  text?: string;
  skills?: SkillRow[];
  entries?: ResumeEntry[];
}

export interface ResumeSettings {
  fontFamily: FontFamilyId;
  fontSizePt: number;
  lineHeight: number;
  marginIn: number;
  sectionGapPt: number;
  entryGapPt: number;
  paperSize: PaperSize;
  theme: ResumeTheme;
  uppercaseSections: boolean;
  showPageGuides: boolean;
}

export interface ResumeDocument {
  id: string;
  name: string;
  updatedAt: string;
  header: ResumeHeader;
  settings: ResumeSettings;
  sections: ResumeSection[];
}

export function uid(prefix = "id"): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}
