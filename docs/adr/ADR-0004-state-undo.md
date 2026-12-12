# ADR-0004 State and undo

Status: accepted for the overnight run 2026-12-12 (owner review pending, see docs/MORNING_REVIEW.md).

The Dial Document is plain JSON. All edits go through command objects that produce a new document (immutable updates) and carry their inverse or are replayed from a snapshot; the history stack lives in the document package so the command line and the application share it. React state holds the current document and the history; the kernel never sees React.
