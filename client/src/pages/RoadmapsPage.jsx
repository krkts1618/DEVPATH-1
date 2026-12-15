import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Archive,
  Clock,
  Compass,
  FileJson,
  Pause,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  AnimatedProgressBar,
  StaggerContainer,
  StaggerItem,
  TactileCard,
} from '../components/MotionPrimitives.jsx';
import SyllabusImportModal from '../components/SyllabusImportModal.jsx';
import api, { extractErrorMessage, toastBus } from '../lib/api.js';
import useSWRQuery from '../lib/useSWRQuery.js';

export default function RoadmapsPage() {
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [modalInitialTab, setModalInitialTab] = useState('visual');

  const { data: roadmaps = [], isLoading, refetch } = useSWRQuery(
    '/roadmaps',
    async () => (await api.get('/roadmaps')).data.data
  );

  const { data: categoryRows = [] } = useSWRQuery(
    '/roadmaps/categories',
    async () => (await api.get('/roadmaps/categories')).data.data
  );

  const categories = useMemo(() => {
    const names = new Set(categoryRows.map((c) => c.name));
    roadmaps.forEach((r) => {
      if (r.category?.name) names.add(r.category.name);
    });
    return Array.from(names);
  }, [categoryRows, roadmaps]);

  const filtered = useMemo(() => {
    return roadmaps.filter((rm) => {
      if (statusFilter !== 'all' && rm.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && rm.category?.name !== categoryFilter) {
        return false;
      }
      return true;
    });
  }, [roadmaps, statusFilter, categoryFilter]);

  const handleStatusChange = async (rm, nextStatus) => {
    try {
      await api.patch(`/roadmaps/${rm.id}/status`, { status: nextStatus });
      refetch();
      toastBus.emit({
        type: 'success',
        title: 'Status Updated',
        message: `"${rm.title}" is now ${nextStatus}.`,
      });
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Update Failed',
        message: extractErrorMessage(err),
      });
    }
  };

  const handleDelete = async (rm) => {
    try {
      await api.delete(`/roadmaps/${rm.id}`);
      refetch();
      toastBus.emit({
        type: 'info',
        title: 'Roadmap Deleted',
        message: `"${rm.title}" removed.`,
      });
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Delete Failed',
        message: extractErrorMessage(err),
      });
    }
  };

  const openModal = (tabName) => {
    setModalInitialTab(tabName);
    setModalOpen(true);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[var(--dp-text)]">
            Learning Roadmaps
          </h1>
          <p className="text-sm text-[var(--dp-text-secondary)]">
            Build your own roadmaps one by one, pause secondary tracks without losing progress, or import JSON syllabi.
          </p>
        </div>

        <motion.button
          type="button"
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.97 }}
          onClick={() => openModal('visual')}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-sm font-semibold transition-colors cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          New Roadmap
        </motion.button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 dp-card p-1 rounded-xl">
          {['all', 'active', 'paused', 'archived'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors cursor-pointer ${
                statusFilter === st
                  ? 'bg-[#3B8266] text-white'
                  : 'text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)]'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3 py-2 rounded-xl dp-card text-xs font-medium text-[var(--dp-text)]"
        >
          <option value="all">All Categories</option>
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
      </div>

      {isLoading && roadmaps.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-52 rounded-2xl dp-card animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <TactileCard
          hoverLift={false}
          className="p-12 text-center space-y-4 border-dashed border-[#3B8266]/35"
        >
          <div className="w-12 h-12 rounded-2xl bg-[#3B8266]/15 border border-[#3B8266]/30 flex items-center justify-center mx-auto text-[#52A683]">
            <Compass className="w-6 h-6" />
          </div>
          <div className="max-w-md mx-auto space-y-1">
            <p className="text-base font-bold text-[var(--dp-text)]">
              {roadmaps.length === 0
                ? 'No roadmaps created yet'
                : 'No roadmaps match your current filters'}
            </p>
            <p className="text-xs text-[var(--dp-text-secondary)]">
              {roadmaps.length === 0
                ? 'Create your first roadmap with custom modules, days, and tasks—or paste a JSON syllabus.'
                : 'Try switching status or category filters, or create a new roadmap.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => openModal('visual')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Create Roadmap
            </button>
            <button
              type="button"
              onClick={() => openModal('json')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl dp-card-alt text-xs font-semibold text-[var(--dp-text)] hover:border-[#3B8266]/50 cursor-pointer"
            >
              <FileJson className="w-3.5 h-3.5 text-[#52A683]" /> Import JSON Syllabus
            </button>
          </div>
        </TactileCard>
      ) : (
        <StaggerContainer className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((rm) => (
            <StaggerItem key={rm.id}>
              <TactileCard className="p-5 h-full flex flex-col justify-between gap-4">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full dp-card-alt text-[#52A683] truncate">
                      {rm.category?.name || 'Uncategorized'}
                    </span>
                    <span
                      className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded-full ${
                        rm.status === 'active'
                          ? 'bg-[#3B8266]/20 text-[#52A683]'
                          : rm.status === 'paused'
                            ? 'bg-[#D99B42]/20 text-[#D99B42]'
                            : 'dp-card-alt text-[var(--dp-text-secondary)]'
                      }`}
                    >
                      {rm.status}
                    </span>
                  </div>

                  <Link
                    to={`/roadmaps/${rm.id}`}
                    className="block text-base font-bold text-[var(--dp-text)] hover:text-[#52A683] transition-colors"
                  >
                    {rm.title}
                  </Link>

                  {rm.description && (
                    <p className="text-xs text-[var(--dp-text-secondary)] line-clamp-2">
                      {rm.description}
                    </p>
                  )}
                </div>

                <div className="space-y-3">
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="font-mono text-[var(--dp-text-secondary)]">
                        {rm.completedDays}/{rm.totalDays} days
                      </span>
                      <span className="font-mono font-semibold text-[#52A683]">
                        {rm.progressPercent}%
                      </span>
                    </div>
                    <AnimatedProgressBar percent={rm.progressPercent || 0} />
                  </div>

                  <div className="pt-2 border-t border-[var(--dp-border)] flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 text-xs font-mono text-[var(--dp-text-secondary)]">
                      <Clock className="w-3.5 h-3.5" />
                      {rm.dailyTargetMinutes}m/day
                    </span>

                    <div className="flex items-center gap-1.5">
                      {rm.status === 'active' ? (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(rm, 'paused')}
                          className="p-1.5 rounded-lg dp-card-alt text-[var(--dp-text-secondary)] hover:text-[#D99B42] cursor-pointer"
                          title="Pause roadmap"
                        >
                          <Pause className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(rm, 'active')}
                          className="p-1.5 rounded-lg dp-card-alt text-[var(--dp-text-secondary)] hover:text-[#52A683] cursor-pointer"
                          title="Activate / Resume roadmap"
                        >
                          <Play className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {rm.status !== 'archived' && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(rm, 'archived')}
                          className="p-1.5 rounded-lg dp-card-alt text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)] cursor-pointer"
                          title="Archive roadmap"
                        >
                          <Archive className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDelete(rm)}
                        className="p-1.5 rounded-lg dp-card-alt text-[var(--dp-text-secondary)] hover:text-[#D46A5E] cursor-pointer"
                        title="Delete roadmap"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </TactileCard>
            </StaggerItem>
          ))}
        </StaggerContainer>
      )}

      <SyllabusImportModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        initialTab={modalInitialTab}
        existingCategories={categories}
        onSuccess={(created) => {
          refetch();
          if (created?.id) {
            navigate(`/roadmaps/${created.id}`);
          }
        }}
      />
    </div>
  );
}
