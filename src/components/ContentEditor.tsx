import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Eye,
  EyeOff,
  GripVertical,
  Plus,
  Trash2,
} from "lucide-react";
import type {
  ContactItem,
  ResumeDocument,
  ResumeEntry,
  ResumeSection,
  SectionKind,
} from "../types/resume";
import { uid } from "../types/resume";

interface ContentEditorProps {
  doc: ResumeDocument;
  openSectionId: string | null;
  onToggleSection: (id: string) => void;
  onChange: (next: ResumeDocument) => void;
}

type DropPos = "before" | "after";

function reorderList<T extends { id: string }>(
  list: T[],
  sourceId: string,
  targetId: string,
  pos: DropPos
): T[] {
  if (sourceId === targetId) return list;
  const fromIdx = list.findIndex((item) => item.id === sourceId);
  if (fromIdx === -1) return list;
  const copy = [...list];
  const [moved] = copy.splice(fromIdx, 1);
  let toIdx = copy.findIndex((item) => item.id === targetId);
  if (toIdx === -1) return list;
  if (pos === "after") toIdx += 1;
  copy.splice(toIdx, 0, moved);
  return copy;
}

export function ContentEditor({
  doc,
  openSectionId,
  onToggleSection,
  onChange,
}: ContentEditorProps) {
  const [dragSecId, setDragSecId] = useState<string | null>(null);
  const [secDropTarget, setSecDropTarget] = useState<{ id: string; pos: DropPos } | null>(null);

  const [dragEntry, setDragEntry] = useState<{ secId: string; entryId: string } | null>(null);
  const [entryDropTarget, setEntryDropTarget] = useState<{
    secId: string;
    entryId: string;
    pos: DropPos;
  } | null>(null);

  const docRef = useRef(doc);
  docRef.current = doc;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const sectionRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const entryRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const justDraggedRef = useRef(false);

  /* ---------- POINTER-EVENT SECTION DRAG ---------- */
  useEffect(() => {
    if (!dragSecId) return;
    let latestTarget: { id: string; pos: DropPos } | null = null;

    const handleMove = (ev: PointerEvent) => {
      ev.preventDefault();
      let found: { id: string; pos: DropPos } | null = null;
      const ordered = docRef.current.sections;
      for (const sec of ordered) {
        if (sec.id === dragSecId) continue;
        const el = sectionRefs.current.get(sec.id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (ev.clientY >= rect.top - 12 && ev.clientY <= rect.bottom + 12) {
          const pos: DropPos = ev.clientY < rect.top + rect.height / 2 ? "before" : "after";
          found = { id: sec.id, pos };
          break;
        }
      }
      // Fallback if dragged above first or below last card
      if (!found && ordered.length > 1) {
        const others = ordered.filter((s) => s.id !== dragSecId);
        const firstEl = sectionRefs.current.get(others[0].id);
        const lastEl = sectionRefs.current.get(others[others.length - 1].id);
        if (firstEl && ev.clientY < firstEl.getBoundingClientRect().top) {
          found = { id: others[0].id, pos: "before" };
        } else if (lastEl && ev.clientY > lastEl.getBoundingClientRect().bottom) {
          found = { id: others[others.length - 1].id, pos: "after" };
        }
      }
      latestTarget = found;
      setSecDropTarget(found);
    };

    const handleUp = () => {
      if (latestTarget && latestTarget.id !== dragSecId) {
        const currentDoc = docRef.current;
        onChangeRef.current({
          ...currentDoc,
          sections: reorderList(
            currentDoc.sections,
            dragSecId,
            latestTarget.id,
            latestTarget.pos
          ),
        });
      }
      justDraggedRef.current = true;
      window.setTimeout(() => {
        justDraggedRef.current = false;
      }, 150);
      setDragSecId(null);
      setSecDropTarget(null);
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
    document.body.style.userSelect = "none";
    document.body.style.cursor = "grabbing";

    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
    };
  }, [dragSecId]);

  /* ---------- POINTER-EVENT ENTRY DRAG ---------- */
  useEffect(() => {
    if (!dragEntry) return;
    let latestTarget: { secId: string; entryId: string; pos: DropPos } | null = null;

    const handleMove = (ev: PointerEvent) => {
      ev.preventDefault();
      const sec = docRef.current.sections.find((s) => s.id === dragEntry.secId);
      const entries = sec?.entries || [];
      let found: { secId: string; entryId: string; pos: DropPos } | null = null;
      for (const entry of entries) {
        if (entry.id === dragEntry.entryId) continue;
        const el = entryRefs.current.get(entry.id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (ev.clientY >= rect.top - 10 && ev.clientY <= rect.bottom + 10) {
          const pos: DropPos = ev.clientY < rect.top + rect.height / 2 ? "before" : "after";
          found = { secId: dragEntry.secId, entryId: entry.id, pos };
          break;
        }
      }
      latestTarget = found;
      setEntryDropTarget(found);
    };

    const handleUp = () => {
      if (latestTarget && latestTarget.entryId !== dragEntry.entryId) {
        const currentDoc = docRef.current;
        onChangeRef.current({
          ...currentDoc,
          sections: currentDoc.sections.map((s) =>
            s.id === dragEntry.secId
              ? {
                  ...s,
                  entries: reorderList(
                    s.entries || [],
                    dragEntry.entryId,
                    latestTarget!.entryId,
                    latestTarget!.pos
                  ),
                }
              : s
          ),
        });
      }
      setDragEntry(null);
      setEntryDropTarget(null);
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
    document.body.style.userSelect = "none";
    document.body.style.cursor = "grabbing";

    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
    };
  }, [dragEntry]);

  const startSectionPointerDrag = (ev: React.PointerEvent, secId: string) => {
    if (ev.button !== 0) return;
    ev.stopPropagation();
    ev.preventDefault();
    setDragSecId(secId);
  };

  const startEntryPointerDrag = (ev: React.PointerEvent, secId: string, entryId: string) => {
    if (ev.button !== 0) return;
    ev.stopPropagation();
    ev.preventDefault();
    setDragEntry({ secId, entryId });
  };

  const updateHeader = (patch: Partial<ResumeDocument["header"]>) => {
    onChange({ ...doc, header: { ...doc.header, ...patch } });
  };

  const updateContactItem = (rowIdx: number, itemIdx: number, patch: Partial<ContactItem>) => {
    const rows = doc.header.contactRows.map((row, r) =>
      r === rowIdx ? row.map((item, i) => (i === itemIdx ? { ...item, ...patch } : item)) : row
    );
    updateHeader({ contactRows: rows });
  };

  const addContactItem = (rowIdx: number) => {
    const rows = doc.header.contactRows.map((row, r) =>
      r === rowIdx ? [...row, { id: uid("c"), label: "", href: "" }] : row
    );
    updateHeader({ contactRows: rows });
  };

  const removeContactItem = (rowIdx: number, itemIdx: number) => {
    const rows = doc.header.contactRows
      .map((row, r) => (r === rowIdx ? row.filter((_, i) => i !== itemIdx) : row))
      .filter((row, idx) => row.length > 0 || idx === 0);
    updateHeader({ contactRows: rows });
  };

  const addContactRow = () => {
    updateHeader({
      contactRows: [...doc.header.contactRows, [{ id: uid("c"), label: "", href: "" }]],
    });
  };

  const updateSection = (secId: string, updater: (sec: ResumeSection) => ResumeSection) => {
    onChange({
      ...doc,
      sections: doc.sections.map((s) => (s.id === secId ? updater(s) : s)),
    });
  };

  const moveSection = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= doc.sections.length) return;
    const copy = [...doc.sections];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    onChange({ ...doc, sections: copy });
  };

  const deleteSection = (secId: string) => {
    onChange({ ...doc, sections: doc.sections.filter((s) => s.id !== secId) });
  };

  const addSection = (title: string, kind: SectionKind) => {
    const newSec: ResumeSection = {
      id: uid("sec"),
      title,
      kind,
      visible: true,
      text: kind === "text" ? "" : undefined,
      skills: kind === "skills" ? [{ id: uid("sk"), label: "Category", value: "" }] : undefined,
      entries:
        kind === "entries"
          ? [
              {
                id: uid("e"),
                title: "Organization or Project",
                rightTop: "2026",
                subtitle: "Role or Stack",
                bullets: [{ id: uid("b"), text: "" }],
              },
            ]
          : undefined,
    };
    onChange({ ...doc, sections: [...doc.sections, newSec] });
    onToggleSection(newSec.id);
  };

  const moveEntry = (secId: string, idx: number, dir: -1 | 1) => {
    updateSection(secId, (sec) => {
      const entries = [...(sec.entries || [])];
      const target = idx + dir;
      if (target < 0 || target >= entries.length) return sec;
      const [item] = entries.splice(idx, 1);
      entries.splice(target, 0, item);
      return { ...sec, entries };
    });
  };

  const updateEntry = (secId: string, entryId: string, patch: Partial<ResumeEntry>) => {
    updateSection(secId, (sec) => ({
      ...sec,
      entries: (sec.entries || []).map((e) => (e.id === entryId ? { ...e, ...patch } : e)),
    }));
  };

  const headerOpen = openSectionId === "__header__";

  return (
    <>
      {/* HEADER & CONTACT */}
      <div className="card">
        <div className="card-header" onClick={() => onToggleSection("__header__")}>
          <div className="card-title-row">
            {headerOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
            <span className="card-title">Header &amp; Contact</span>
          </div>
          <span className="card-tag">Top</span>
        </div>
        {headerOpen && (
          <div className="card-body">
            <div className="field-grid">
              <div className="field">
                <label>Full Name</label>
                <input
                  className="input"
                  value={doc.header.fullName}
                  onChange={(e) => updateHeader({ fullName: e.target.value })}
                  placeholder="Jordan Patel"
                />
              </div>
              <div className="field">
                <label>Role Headline (optional)</label>
                <input
                  className="input"
                  value={doc.header.headline}
                  onChange={(e) => updateHeader({ headline: e.target.value })}
                  placeholder="Senior Software Engineer"
                />
              </div>
            </div>

            <div className="field">
              <label>Header Alignment</label>
              <div className="seg-tabs" style={{ width: "fit-content" }}>
                <button
                  type="button"
                  className={`seg-tab ${doc.header.alignment === "center" ? "active" : ""}`}
                  onClick={() => updateHeader({ alignment: "center" })}
                >
                  Centered
                </button>
                <button
                  type="button"
                  className={`seg-tab ${doc.header.alignment === "left" ? "active" : ""}`}
                  onClick={() => updateHeader({ alignment: "left" })}
                >
                  Left Aligned
                </button>
              </div>
            </div>

            {doc.header.contactRows.map((row, rowIdx) => (
              <div className="subcard" key={rowIdx}>
                <div className="subcard-top">
                  <span style={{ fontSize: 11, color: "var(--text-secondary)", fontWeight: 600 }}>
                    Contact Line {rowIdx + 1}
                  </span>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ height: 24, padding: "0 7px" }}
                    onClick={() => addContactItem(rowIdx)}
                  >
                    <Plus size={12} /> Item
                  </button>
                </div>
                {row.map((item, itemIdx) => (
                  <div className="contact-chip-row" key={item.id}>
                    <input
                      className="input"
                      value={item.label}
                      onChange={(e) => updateContactItem(rowIdx, itemIdx, { label: e.target.value })}
                      placeholder="Label (e.g. github.com/you)"
                    />
                    <input
                      className="input"
                      value={item.href || ""}
                      onChange={(e) => updateContactItem(rowIdx, itemIdx, { href: e.target.value })}
                      placeholder="Optional URL / mailto:"
                    />
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon btn-danger"
                      title="Remove item"
                      onClick={() => removeContactItem(rowIdx, itemIdx)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            ))}

            {doc.header.contactRows.length < 3 && (
              <button type="button" className="btn" onClick={addContactRow}>
                <Plus size={13} /> Add Contact Line
              </button>
            )}
          </div>
        )}
      </div>

      {/* DRAGGABLE SECTIONS */}
      {doc.sections.map((sec, secIdx) => {
        const isOpen = openSectionId === sec.id;
        const isDragging = dragSecId === sec.id;
        const dropClass = secDropTarget?.id === sec.id ? `drop-${secDropTarget.pos}` : "";

        return (
          <div
            ref={(el) => {
              if (el) sectionRefs.current.set(sec.id, el);
              else sectionRefs.current.delete(sec.id);
            }}
            data-section-card={sec.id}
            className={`card ${isDragging ? "dragging" : ""} ${dropClass}`}
            key={sec.id}
            style={{ opacity: isDragging ? 0.45 : sec.visible ? 1 : 0.55 }}
          >
            <div
              className="card-header"
              onClick={() => {
                if (!justDraggedRef.current) onToggleSection(sec.id);
              }}
            >
              <div className="card-title-row">
                <span
                  className="drag-handle"
                  title="Drag to reorder section"
                  onPointerDown={(e) => startSectionPointerDrag(e, sec.id)}
                  onClick={(e) => e.stopPropagation()}
                >
                  <GripVertical size={14} />
                </span>
                {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                <span className="card-title">{sec.title || "Untitled Section"}</span>
                <span className="card-tag">{sec.kind}</span>
              </div>
              <div className="card-actions" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon"
                  disabled={secIdx === 0}
                  title="Move section up"
                  onClick={() => moveSection(secIdx, -1)}
                >
                  <ChevronUp size={14} />
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon"
                  disabled={secIdx === doc.sections.length - 1}
                  title="Move section down"
                  onClick={() => moveSection(secIdx, 1)}
                >
                  <ChevronDown size={14} />
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon"
                  title={sec.visible ? "Hide section" : "Show section"}
                  onClick={() => updateSection(sec.id, (s) => ({ ...s, visible: !s.visible }))}
                >
                  {sec.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon btn-danger"
                  title="Delete section"
                  onClick={() => deleteSection(sec.id)}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>

            {isOpen && (
              <div className="card-body">
                <div className="field">
                  <label>Section Heading</label>
                  <input
                    className="input"
                    value={sec.title}
                    onChange={(e) => updateSection(sec.id, (s) => ({ ...s, title: e.target.value }))}
                  />
                </div>

                {/* TEXT SECTION */}
                {sec.kind === "text" && (
                  <div className="field">
                    <label>Content</label>
                    <textarea
                      className="textarea"
                      rows={4}
                      value={sec.text || ""}
                      onChange={(e) => updateSection(sec.id, (s) => ({ ...s, text: e.target.value }))}
                    />
                  </div>
                )}

                {/* SKILLS SECTION */}
                {sec.kind === "skills" && (
                  <>
                    {(sec.skills || []).map((row, idx) => (
                      <div className="subcard" key={row.id}>
                        <div className="contact-chip-row">
                          <input
                            className="input"
                            value={row.label}
                            onChange={(e) =>
                              updateSection(sec.id, (s) => ({
                                ...s,
                                skills: (s.skills || []).map((r) =>
                                  r.id === row.id ? { ...r, label: e.target.value } : r
                                ),
                              }))
                            }
                            placeholder="Category (e.g. Languages)"
                          />
                          <input
                            className="input"
                            value={row.value}
                            onChange={(e) =>
                              updateSection(sec.id, (s) => ({
                                ...s,
                                skills: (s.skills || []).map((r) =>
                                  r.id === row.id ? { ...r, value: e.target.value } : r
                                ),
                              }))
                            }
                            placeholder="Python, TypeScript, React..."
                          />
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon btn-danger"
                            title="Delete skill row"
                            disabled={(sec.skills || []).length <= 1 && idx === 0}
                            onClick={() =>
                              updateSection(sec.id, (s) => ({
                                ...s,
                                skills: (s.skills || []).filter((r) => r.id !== row.id),
                              }))
                            }
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                    <button
                      type="button"
                      className="btn"
                      onClick={() =>
                        updateSection(sec.id, (s) => ({
                          ...s,
                          skills: [...(s.skills || []), { id: uid("sk"), label: "", value: "" }],
                        }))
                      }
                    >
                      <Plus size={13} /> Add Skill Row
                    </button>
                  </>
                )}

                {/* DRAGGABLE ENTRIES SECTION */}
                {sec.kind === "entries" && (
                  <>
                    {(sec.entries || []).map((entry, eIdx) => {
                      const isEntryDragging =
                        dragEntry?.secId === sec.id && dragEntry.entryId === entry.id;
                      const entryDropClass =
                        entryDropTarget?.secId === sec.id && entryDropTarget.entryId === entry.id
                          ? `drop-${entryDropTarget.pos}`
                          : "";

                      return (
                        <div
                          ref={(el) => {
                            if (el) entryRefs.current.set(entry.id, el);
                            else entryRefs.current.delete(entry.id);
                          }}
                          className={`subcard ${isEntryDragging ? "dragging" : ""} ${entryDropClass}`}
                          key={entry.id}
                        >
                          <div className="subcard-top">
                            <div style={{ display: "flex", alignItems: "center", gap: 5, minWidth: 0 }}>
                              <span
                                className="drag-handle"
                                title="Drag to reorder entry"
                                onPointerDown={(e) => startEntryPointerDrag(e, sec.id, entry.id)}
                              >
                                <GripVertical size={13} />
                              </span>
                              <span
                                style={{
                                  fontSize: 11.5,
                                  fontWeight: 600,
                                  color: "var(--text-primary)",
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                {entry.title || `Entry ${eIdx + 1}`}
                              </span>
                            </div>
                            <div className="card-actions">
                              <button
                                type="button"
                                className="btn btn-ghost btn-icon"
                                disabled={eIdx === 0}
                                onClick={() => moveEntry(sec.id, eIdx, -1)}
                                title="Move up"
                              >
                                <ChevronUp size={13} />
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost btn-icon"
                                disabled={eIdx === (sec.entries || []).length - 1}
                                onClick={() => moveEntry(sec.id, eIdx, 1)}
                                title="Move down"
                              >
                                <ChevronDown size={13} />
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost btn-icon btn-danger"
                                title="Delete entry"
                                onClick={() =>
                                  updateSection(sec.id, (s) => ({
                                    ...s,
                                    entries: (s.entries || []).filter((it) => it.id !== entry.id),
                                  }))
                                }
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>

                          <div className="field-grid">
                            <div className="field">
                              <label>Title (Company / Project / School)</label>
                              <input
                                className="input"
                                value={entry.title}
                                onChange={(e) =>
                                  updateEntry(sec.id, entry.id, { title: e.target.value })
                                }
                              />
                            </div>
                            <div className="field">
                              <label>Right Meta (Date or Links)</label>
                              <input
                                className="input"
                                value={entry.rightTop}
                                onChange={(e) =>
                                  updateEntry(sec.id, entry.id, { rightTop: e.target.value })
                                }
                              />
                            </div>
                          </div>

                          <div className="field-grid">
                            <div className="field">
                              <label>Subtitle (Role / Stack / Degree)</label>
                              <input
                                className="input"
                                value={entry.subtitle}
                                onChange={(e) =>
                                  updateEntry(sec.id, entry.id, { subtitle: e.target.value })
                                }
                              />
                            </div>
                            <div className="field">
                              <label>Right Sub-Meta (Repo URL / Location)</label>
                              <input
                                className="input"
                                value={entry.subtitleRight || ""}
                                onChange={(e) =>
                                  updateEntry(sec.id, entry.id, { subtitleRight: e.target.value })
                                }
                                placeholder="Optional"
                              />
                            </div>
                          </div>

                          <div className="field-grid">
                            <div className="field">
                              <label>Title Link (optional)</label>
                              <input
                                className="input"
                                value={entry.titleUrl || ""}
                                onChange={(e) =>
                                  updateEntry(sec.id, entry.id, { titleUrl: e.target.value })
                                }
                                placeholder="https://..."
                              />
                            </div>
                            <div className="field">
                              <label>Right Sub-Link (optional)</label>
                              <input
                                className="input"
                                value={entry.subtitleRightUrl || ""}
                                onChange={(e) =>
                                  updateEntry(sec.id, entry.id, {
                                    subtitleRightUrl: e.target.value,
                                  })
                                }
                                placeholder="https://github.com/..."
                              />
                            </div>
                          </div>

                          <div className="field">
                            <label>Bullets</label>
                            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                              {entry.bullets.map((b, bIdx) => (
                                <div className="bullet-row" key={b.id}>
                                  <textarea
                                    className="textarea"
                                    rows={2}
                                    value={b.text}
                                    onChange={(e) =>
                                      updateEntry(sec.id, entry.id, {
                                        bullets: entry.bullets.map((it) =>
                                          it.id === b.id ? { ...it, text: e.target.value } : it
                                        ),
                                      })
                                    }
                                    placeholder={`Bullet ${bIdx + 1}`}
                                  />
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-icon btn-danger"
                                    title="Delete bullet"
                                    onClick={() =>
                                      updateEntry(sec.id, entry.id, {
                                        bullets: entry.bullets.filter((it) => it.id !== b.id),
                                      })
                                    }
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </div>
                              ))}
                              <button
                                type="button"
                                className="btn"
                                style={{ width: "fit-content", height: 26 }}
                                onClick={() =>
                                  updateEntry(sec.id, entry.id, {
                                    bullets: [...entry.bullets, { id: uid("b"), text: "" }],
                                  })
                                }
                              >
                                <Plus size={12} /> Add Bullet
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    <button
                      type="button"
                      className="btn"
                      onClick={() =>
                        updateSection(sec.id, (s) => ({
                          ...s,
                          entries: [
                            ...(s.entries || []),
                            {
                              id: uid("e"),
                              title: "New Entry",
                              rightTop: "2026",
                              subtitle: "Role or Stack",
                              bullets: [{ id: uid("b"), text: "" }],
                            },
                          ],
                        }))
                      }
                    >
                      <Plus size={13} /> Add Entry to {sec.title}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        );
      })}

      {/* ADD ANY SECTION */}
      <div className="add-section-bar">
        <span style={{ fontSize: 11.5, fontWeight: 600, color: "var(--text-secondary)" }}>
          Add Section
        </span>
        <div className="add-section-buttons">
          <button type="button" className="btn" onClick={() => addSection("Experience", "entries")}>
            <Plus size={12} /> Experience
          </button>
          <button type="button" className="btn" onClick={() => addSection("Projects", "entries")}>
            <Plus size={12} /> Projects
          </button>
          <button type="button" className="btn" onClick={() => addSection("Skills", "skills")}>
            <Plus size={12} /> Skills
          </button>
          <button type="button" className="btn" onClick={() => addSection("Summary", "text")}>
            <Plus size={12} /> Summary / Text
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => addSection("Publications", "entries")}
          >
            <Plus size={12} /> Publications
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => addSection("Certifications", "entries")}
          >
            <Plus size={12} /> Certifications
          </button>
          <button type="button" className="btn" onClick={() => addSection("Awards", "entries")}>
            <Plus size={12} /> Awards
          </button>
        </div>
      </div>
    </>
  );
}
