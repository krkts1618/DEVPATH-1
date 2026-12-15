import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { marked } from 'marked';
import Prism from 'prismjs';
import 'prismjs/components/prism-bash';
import 'prismjs/components/prism-java';
import 'prismjs/components/prism-javascript';
import 'prismjs/components/prism-json';
import 'prismjs/components/prism-python';
import 'prismjs/components/prism-sql';
import {
  Archive,
  ArrowLeft,
  FileText,
  Pin,
  Plus,
  Repeat,
  Save,
  Search,
  Star,
  Trash2,
} from 'lucide-react';
import api, { extractErrorMessage, toastBus } from '../lib/api.js';
import useSWRQuery from '../lib/useSWRQuery.js';

const TEMPLATES = {
  blank: {
    label: 'Blank',
    content: '# Notes\n\nWrite your engineering notes here...\n',
  },
  dsa_pattern: {
    label: 'DSA Pattern',
    content: `# Pattern: Sliding Window

## When to Use
- Contiguous subarray or substring constraints
- Monotonic window expansion & shrinking

## Template Code
\`\`\`javascript
function slidingWindow(nums, k) {
  let left = 0;
  let sum = 0;
  let best = 0;
  for (let right = 0; right < nums.length; right++) {
    sum += nums[right];
    while (sum > k) {
      sum -= nums[left++];
    }
    best = Math.max(best, right - left + 1);
  }
  return best;
}
\`\`\`

## Edge Cases
- Empty array / negative numbers
`,
  },
  system_design: {
    label: 'System Design / Core CS',
    content: `# System Design / Core CS Topic

## Problem Statement & Scale
- Target QPS / Latency SLA:

## Architecture & Data Model
\`\`\`sql
-- Core schema or index strategy
CREATE INDEX idx_example ON table_name (col_a, col_b);
\`\`\`

## Trade-offs & Bottlenecks
- Consistency vs Availability:
- Caching & Invalidations:
`,
  },
  vocab: {
    label: 'English–Telugu Vocab',
    content: `# Daily Vocabulary Set

| Word | Telugu Meaning | Example Sentence |
| --- | --- | --- |
| **Resilient** | తట్టుకోగల (Thattukogala) | Our service remained resilient during regional failover. |
| **Idempotent** | పునరావృతమైనా ఫలితం మారని | Retryable payment endpoints must be idempotent. |
| **Pragmatic** | ఆచరణాత్మకమైన | We chose a pragmatic PostgreSQL indexing strategy. |
`,
  },
};

export default function NotesPage() {
  const [searchParams] = useSearchParams();
  const previewRef = useRef(null);

  const [search, setSearch] = useState('');
  const [tagFilter, setTagFilter] = useState('all');
  const [showArchived, setShowArchived] = useState(false);

  const [activeNoteId, setActiveNoteId] = useState(
    () => searchParams.get('id') || null
  );
  const [title, setTitle] = useState('');
  const [content, setContent] = useState(TEMPLATES.blank.content);
  const [templateType, setTemplateType] = useState('blank');
  const [roadmapId, setRoadmapId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [isFavorite, setIsFavorite] = useState(false);
  const [isArchived, setIsArchived] = useState(false);
  const [saving, setSaving] = useState(false);
  const [mobileView, setMobileView] = useState(() =>
    searchParams.get('id') || searchParams.get('new') === '1' ? 'editor' : 'list'
  );

  const { data: notes = [], refetch } = useSWRQuery(
    '/notes',
    async () => (await api.get('/notes')).data.data
  );

  const { data: roadmaps = [] } = useSWRQuery(
    '/roadmaps',
    async () => (await api.get('/roadmaps')).data.data
  );

  const { data: projects = [] } = useSWRQuery(
    '/projects',
    async () => (await api.get('/projects')).data.data
  );

  const allTags = useMemo(() => {
    const set = new Set();
    notes.forEach((n) => n.tags?.forEach((t) => set.add(t.name)));
    return Array.from(set).sort();
  }, [notes]);

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notes.filter((n) => {
      if (Boolean(n.isArchived) !== showArchived) return false;
      if (tagFilter !== 'all' && !n.tags?.some((t) => t.name === tagFilter)) {
        return false;
      }
      if (
        q &&
        !n.title.toLowerCase().includes(q) &&
        !n.content.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [notes, showArchived, tagFilter, search]);

  const selectNote = (note, switchToEditor = true) => {
    setActiveNoteId(note.id);
    setTitle(note.title);
    setContent(note.content);
    setTemplateType(note.templateType || 'blank');
    setRoadmapId(note.roadmapId || '');
    setProjectId(note.projectId || '');
    setTagsInput((note.tags || []).map((t) => t.name).join(', '));
    setIsPinned(Boolean(note.isPinned));
    setIsFavorite(Boolean(note.isFavorite));
    setIsArchived(Boolean(note.isArchived));
    if (switchToEditor) setMobileView('editor');
  };

  const startNewNote = (
    tpl = 'blank',
    prefillTitle = '',
    prefillRoadmap = '',
    prefillProject = '',
    switchToEditor = true
  ) => {
    setActiveNoteId(null);
    setTitle(prefillTitle);
    setTemplateType(tpl);
    setContent(TEMPLATES[tpl]?.content || TEMPLATES.blank.content);
    setRoadmapId(prefillRoadmap);
    setProjectId(prefillProject);
    setTagsInput('');
    setIsPinned(false);
    setIsFavorite(false);
    setIsArchived(false);
    if (switchToEditor) setMobileView('editor');
  };

  useEffect(() => {
    const paramId = searchParams.get('id');
    const isNew = searchParams.get('new') === '1';
    if (isNew) {
      startNewNote(
        'blank',
        searchParams.get('title') || '',
        searchParams.get('roadmapId') || '',
        searchParams.get('projectId') || ''
      );
    } else if (paramId && notes.length > 0) {
      const found = notes.find((n) => n.id === paramId);
      if (found) selectNote(found, true);
    } else if (!activeNoteId && notes.length > 0 && !title) {
      selectNote(notes[0], false);
    }
  }, [searchParams, notes]); // eslint-disable-line react-hooks/exhaustive-deps

  const renderedHtml = useMemo(() => {
    return marked.parse(content || '', { breaks: true, gfm: true });
  }, [content]);

  useEffect(() => {
    if (previewRef.current) {
      Prism.highlightAllUnder(previewRef.current);
    }
  }, [renderedHtml]);

  const handleApplyTemplate = (tplKey) => {
    setTemplateType(tplKey);
    setContent(TEMPLATES[tplKey]?.content || '');
    if (!title.trim()) {
      setTitle(`${TEMPLATES[tplKey].label} Note`);
    }
  };

  const handleSave = async (overrides = {}) => {
    if (!title.trim()) {
      toastBus.emit({
        type: 'warning',
        title: 'Title Required',
        message: 'Give your note a title before saving.',
      });
      return;
    }

    setSaving(true);
    try {
      const tags = tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      const payload = {
        title: title.trim(),
        content,
        templateType,
        roadmapId: roadmapId || null,
        projectId: projectId || null,
        isPinned: overrides.isPinned ?? isPinned,
        isFavorite: overrides.isFavorite ?? isFavorite,
        isArchived: overrides.isArchived ?? isArchived,
        tags,
      };

      let saved;
      if (activeNoteId) {
        saved = (await api.patch(`/notes/${activeNoteId}`, payload)).data.data;
      } else {
        saved = (await api.post('/notes', payload)).data.data;
        setActiveNoteId(saved.id);
      }

      refetch();
      toastBus.emit({
        type: 'success',
        title: 'Note Saved',
        message: `"${saved.title}" updated.`,
      });
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Save Failed',
        message: extractErrorMessage(err),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!activeNoteId) return;
    try {
      await api.delete(`/notes/${activeNoteId}`);
      startNewNote('blank', '', '', '', false);
      setMobileView('list');
      refetch();
      toastBus.emit({ type: 'info', title: 'Note Deleted' });
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Delete Failed',
        message: extractErrorMessage(err),
      });
    }
  };

  const handleSendToRevision = async () => {
    if (!activeNoteId) {
      toastBus.emit({
        type: 'warning',
        title: 'Save Note First',
        message: 'Save the note before sending it to spaced repetition.',
      });
      return;
    }
    try {
      await api.post(`/notes/${activeNoteId}/to-revision`, {});
      toastBus.emit({
        type: 'success',
        title: 'Sent to Revision',
        message: `"${title}" added to your Spaced Repetition deck.`,
      });
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Revision Sync Failed',
        message: extractErrorMessage(err),
      });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[var(--dp-text)]">
            Engineering Notes
          </h1>
          <p className="text-xs text-[var(--dp-text-secondary)]">
            Markdown editor with PrismJS syntax highlighting, templates, and 1-click spaced repetition sync.
          </p>
        </div>
        <button
          type="button"
          onClick={() => startNewNote()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-sm font-semibold cursor-pointer"
        >
          <Plus className="w-4 h-4" /> New Note
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 min-h-[72vh]">
        {/* Left Note List */}
        <div
          className={`lg:col-span-3 dp-card rounded-2xl p-3.5 flex-col gap-3 min-w-0 ${
            mobileView === 'list' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          <div className="flex items-center gap-2 px-2.5 py-2 rounded-xl dp-card-alt">
            <Search className="w-4 h-4 text-[#52A683]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search notes..."
              className="flex-1 bg-transparent text-xs text-[var(--dp-text)] focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <select
              value={tagFilter}
              onChange={(e) => setTagFilter(e.target.value)}
              className="flex-1 px-2.5 py-1.5 rounded-lg dp-card-alt text-xs text-[var(--dp-text)]"
            >
              <option value="all">All Tags</option>
              {allTags.map((t) => (
                <option key={t} value={t}>
                  #{t}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                showArchived
                  ? 'bg-[#D99B42]/20 text-[#D99B42]'
                  : 'dp-card-alt text-[var(--dp-text-secondary)]'
              }`}
            >
              {showArchived ? 'Archived' : 'Active'}
            </button>
          </div>

          <div className="flex-1 overflow-y-auto space-y-1.5 max-h-[55vh]">
            {filteredNotes.length === 0 ? (
              <div className="py-10 text-center text-xs text-[var(--dp-text-secondary)]">
                <FileText className="w-6 h-6 mx-auto mb-1.5 opacity-50" />
                No notes found.
              </div>
            ) : (
              filteredNotes.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => selectNote(n)}
                  className={`w-full text-left p-2.5 rounded-xl border transition-colors cursor-pointer ${
                    activeNoteId === n.id
                      ? 'bg-[#3B8266]/15 border-[#3B8266]/45'
                      : 'dp-card-alt border-transparent hover:border-[var(--dp-border)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-semibold text-[var(--dp-text)] truncate">
                      {n.title}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      {n.isPinned && <Pin className="w-3 h-3 text-[#52A683]" />}
                      {n.isFavorite && <Star className="w-3 h-3 text-[#D99B42]" />}
                    </div>
                  </div>
                  <p className="text-[10px] font-mono text-[var(--dp-text-secondary)] mt-0.5">
                    {n.templateType}
                  </p>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Right Split-Pane Editor & Preview */}
        <div
          className={`lg:col-span-9 dp-card rounded-2xl p-4 sm:p-5 flex-col gap-4 min-w-0 ${
            mobileView === 'editor' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--dp-border)]">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMobileView('list')}
                className="lg:hidden inline-flex items-center gap-1 px-2.5 py-1 rounded-lg dp-card-alt text-xs font-semibold text-[#52A683] cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Notes
              </button>
              {Object.entries(TEMPLATES).map(([key, tpl]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleApplyTemplate(key)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                    templateType === key
                      ? 'bg-[#3B8266]/20 text-[#52A683] border border-[#3B8266]/40'
                      : 'dp-card-alt text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)]'
                  }`}
                >
                  {tpl.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const next = !isPinned;
                  setIsPinned(next);
                  if (activeNoteId) handleSave({ isPinned: next });
                }}
                className={`p-2 rounded-lg dp-card-alt cursor-pointer ${
                  isPinned ? 'text-[#52A683]' : 'text-[var(--dp-text-secondary)]'
                }`}
                title="Pin note"
              >
                <Pin className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !isFavorite;
                  setIsFavorite(next);
                  if (activeNoteId) handleSave({ isFavorite: next });
                }}
                className={`p-2 rounded-lg dp-card-alt cursor-pointer ${
                  isFavorite ? 'text-[#D99B42]' : 'text-[var(--dp-text-secondary)]'
                }`}
                title="Favorite note"
              >
                <Star className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !isArchived;
                  setIsArchived(next);
                  if (activeNoteId) handleSave({ isArchived: next });
                }}
                className={`p-2 rounded-lg dp-card-alt cursor-pointer ${
                  isArchived ? 'text-[#D99B42]' : 'text-[var(--dp-text-secondary)]'
                }`}
                title="Archive note"
              >
                <Archive className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleSendToRevision}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg dp-card-alt text-xs font-medium text-[#D99B42] hover:border-[#D99B42]/50 cursor-pointer"
              >
                <Repeat className="w-3.5 h-3.5" /> Send to Revision
              </button>
              {activeNoteId && (
                <button
                  type="button"
                  onClick={handleDelete}
                  className="p-2 rounded-lg dp-card-alt text-[var(--dp-text-secondary)] hover:text-[#D46A5E] cursor-pointer"
                  title="Delete note"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => handleSave()}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#3B8266] hover:bg-[#52A683] text-white text-xs font-semibold cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>

          {/* Meta Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Note title..."
              className="px-3 py-2 rounded-xl dp-card-alt text-sm font-semibold text-[var(--dp-text)]"
            />
            <input
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="Tags (comma separated, e.g. sql, indexing)"
              className="px-3 py-2 rounded-xl dp-card-alt text-xs text-[var(--dp-text)]"
            />
            <select
              value={roadmapId}
              onChange={(e) => setRoadmapId(e.target.value)}
              className="px-3 py-2 rounded-xl dp-card-alt text-xs text-[var(--dp-text)]"
            >
              <option value="">Link to Roadmap (Optional)</option>
              {roadmaps.map((rm) => (
                <option key={rm.id} value={rm.id}>
                  {rm.title}
                </option>
              ))}
            </select>
            <select
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="px-3 py-2 rounded-xl dp-card-alt text-xs text-[var(--dp-text)]"
            >
              <option value="">Link to Project (Optional)</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>

          {/* Split Editor + Live Preview */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 flex-1 min-h-[420px] min-w-0">
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write Markdown here..."
              className="w-full h-full min-h-[300px] md:min-h-[420px] p-4 rounded-xl dp-card-alt font-mono text-xs leading-relaxed text-[var(--dp-text)] focus:outline-none focus:border-[#3B8266] resize-none min-w-0"
            />
            <div
              ref={previewRef}
              className="w-full h-full min-h-[260px] md:min-h-[420px] max-h-[560px] overflow-y-auto overflow-x-auto p-4 rounded-xl dp-card-alt dp-markdown min-w-0"
              dangerouslySetInnerHTML={{ __html: renderedHtml }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
