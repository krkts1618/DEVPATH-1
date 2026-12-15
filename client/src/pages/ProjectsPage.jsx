import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  FileText,
  FolderKanban,
  Github,
  Globe,
  Layers,
  Plus,
  Trash2,
} from 'lucide-react';
import CreateProjectModal from '../components/CreateProjectModal.jsx';
import {
  AnimatedProgressBar,
  StaggerContainer,
  StaggerItem,
  TactileCard,
} from '../components/MotionPrimitives.jsx';
import api, { extractErrorMessage, toastBus } from '../lib/api.js';
import useSWRQuery from '../lib/useSWRQuery.js';

const STATUS_TABS = [
  { id: 'all', label: 'All' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'planning', label: 'Planning' },
  { id: 'deployed', label: 'Deployed' },
  { id: 'completed', label: 'Completed' },
];

const STATUS_STYLES = {
  planning: 'bg-slate-600/25 text-slate-300 border-slate-500/35',
  planned: 'bg-slate-600/25 text-slate-300 border-slate-500/35',
  in_progress: 'bg-[#3B8266]/20 text-[#52A683] border-[#3B8266]/40',
  deployed: 'bg-[#52A683]/20 text-[#7DB89E] border-[#52A683]/40',
  completed: 'bg-[#D99B42]/20 text-[#D99B42] border-[#D99B42]/40',
  paused: 'bg-[#D46A5E]/18 text-[#D46A5E] border-[#D46A5E]/35',
};

function formatStatusLabel(status = 'in_progress') {
  return status.replace('_', ' ');
}

export default function ProjectsPage() {
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);

  const { data: projects = [], isLoading, refetch } = useSWRQuery(
    '/projects',
    async () => (await api.get('/projects')).data.data
  );

  const filteredProjects = useMemo(() => {
    if (statusFilter === 'all') return projects;
    return projects.filter((p) => {
      if (statusFilter === 'planning') {
        return p.status === 'planning' || p.status === 'planned';
      }
      return p.status === statusFilter;
    });
  }, [projects, statusFilter]);

  const handleDeleteProject = async (e, id, title) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      await api.delete(`/projects/${id}`);
      refetch();
      toastBus.emit({
        type: 'info',
        title: 'Project Deleted',
        message: `"${title}" removed from portfolio.`,
      });
    } catch (err) {
      toastBus.emit({
        type: 'error',
        title: 'Delete Failed',
        message: extractErrorMessage(err),
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Portfolio Overview Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[var(--dp-text)]">
            Engineering Project Studio
          </h1>
          <p className="text-sm text-[var(--dp-text-secondary)]">
            Architect real portfolio builds with 50/50 milestone-task progress, linked notes, and focus sessions.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-sm font-semibold transition-colors cursor-pointer self-start shrink-0"
        >
          <Plus className="w-4 h-4" /> New Project
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 dp-card p-1 rounded-xl max-w-full overflow-x-auto">
          {STATUS_TABS.map((tab) => {
            const active = statusFilter === tab.id;
            const count =
              tab.id === 'all'
                ? projects.length
                : projects.filter((p) =>
                    tab.id === 'planning'
                      ? p.status === 'planning' || p.status === 'planned'
                      : p.status === tab.id
                  ).length;

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#3B8266] text-white'
                    : 'text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)]'
                }`}
              >
                <span>{tab.label}</span>
                <span className="font-mono text-[10px] opacity-80">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Project Cards Grid */}
      {isLoading && projects.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 animate-pulse">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-56 rounded-2xl dp-card" />
          ))}
        </div>
      ) : filteredProjects.length === 0 ? (
        <TactileCard hoverLift={false} className="p-12 text-center space-y-3 border-dashed">
          <div className="w-12 h-12 rounded-2xl dp-card-alt flex items-center justify-center mx-auto text-[#52A683]">
            <FolderKanban className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-[var(--dp-text)]">
            {projects.length === 0
              ? 'No engineering projects yet'
              : `No projects in "${formatStatusLabel(statusFilter)}"`}
          </h2>
          <p className="text-xs text-[var(--dp-text-secondary)] max-w-md mx-auto">
            Launch from a Full-Stack, Backend API, Data Pipeline, or Roadmap Capstone blueprint to break down milestones and architecture notes.
          </p>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#3B8266] hover:bg-[#52A683] text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Start New Project
          </button>
        </TactileCard>
      ) : (
        <StaggerContainer className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredProjects.map((proj) => {
            const progress = proj.weightedProgress ?? 0;
            const statusStyle =
              STATUS_STYLES[proj.status] || STATUS_STYLES.in_progress;

            return (
              <StaggerItem key={proj.id} className="min-w-0">
                <TactileCard className="p-5 flex flex-col justify-between gap-4 h-full min-w-0">
                  <div className="space-y-3 min-w-0">
                    {/* Top Row */}
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={`text-[10px] font-mono font-semibold uppercase px-2.5 py-0.5 rounded-full border ${statusStyle}`}
                      >
                        {formatStatusLabel(proj.status)}
                      </span>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {proj.githubUrl && (
                          <a
                            href={proj.githubUrl}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="p-1.5 rounded-lg dp-card-alt text-[var(--dp-text-secondary)] hover:text-[#52A683]"
                            title="Open GitHub Repository"
                          >
                            <Github className="w-3.5 h-3.5" />
                          </a>
                        )}
                        {proj.liveUrl && (
                          <a
                            href={proj.liveUrl}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="p-1.5 rounded-lg dp-card-alt text-[var(--dp-text-secondary)] hover:text-[#52A683]"
                            title="Open Live Demo"
                          >
                            <Globe className="w-3.5 h-3.5" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={(e) => handleDeleteProject(e, proj.id, proj.title)}
                          className="p-1.5 rounded-lg dp-card-alt text-[var(--dp-text-secondary)] hover:text-[#D46A5E] cursor-pointer"
                          title="Delete Project"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Title & Description */}
                    <Link to={`/projects/${proj.id}`} className="block group min-w-0">
                      <h2 className="text-base font-bold text-[var(--dp-text)] group-hover:text-[#52A683] transition-colors break-words">
                        {proj.title}
                      </h2>
                      {proj.description && (
                        <p className="text-xs text-[var(--dp-text-secondary)] mt-1 line-clamp-2 break-words leading-relaxed">
                          {proj.description}
                        </p>
                      )}
                    </Link>

                    {/* Tech Stack */}
                    {(proj.techStack || []).length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {proj.techStack.slice(0, 5).map((tag) => (
                          <span
                            key={tag}
                            className="text-[10px] font-mono px-2 py-0.5 rounded-md dp-card-alt text-[var(--dp-text-secondary)]"
                          >
                            {tag}
                          </span>
                        ))}
                        {proj.techStack.length > 5 && (
                          <span className="text-[10px] font-mono px-1.5 py-0.5 text-[var(--dp-text-secondary)]">
                            +{proj.techStack.length - 5}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Footer Metrics & Progress */}
                  <div className="space-y-3 pt-2 border-t border-[var(--dp-border)]">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[11px] text-[var(--dp-text-secondary)]">
                          50/50 Weighted Progress
                        </span>
                        <span className="font-mono font-bold text-[#52A683]">
                          {progress}%
                        </span>
                      </div>
                      <AnimatedProgressBar percent={progress} />
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[var(--dp-text-secondary)]">
                      <div className="flex items-center gap-3">
                        <span className="inline-flex items-center gap-1" title="Milestones">
                          <Layers className="w-3 h-3 text-[#52A683]" />
                          {proj.milestonesCompleted ?? 0}/{proj.milestonesTotal ?? 0}M
                        </span>
                        <span className="inline-flex items-center gap-1" title="Tasks">
                          <CheckCircle2 className="w-3 h-3 text-[#52A683]" />
                          {proj.tasksCompleted ?? 0}/{proj.tasksTotal ?? 0}T
                        </span>
                        <span className="inline-flex items-center gap-1" title="Linked Notes">
                          <FileText className="w-3 h-3 text-[#D99B42]" />
                          {proj.linkedNotesCount ?? 0}
                        </span>
                      </div>

                      <Link
                        to={`/projects/${proj.id}`}
                        className="inline-flex items-center gap-1 font-sans font-semibold text-xs text-[#52A683] hover:underline"
                      >
                        Open Studio <ArrowRight className="w-3 h-3" />
                      </Link>
                    </div>
                  </div>
                </TactileCard>
              </StaggerItem>
            );
          })}
        </StaggerContainer>
      )}

      <CreateProjectModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSuccess={(created) => {
          refetch();
          if (created?.id) {
            navigate(`/projects/${created.id}`);
          }
        }}
      />
    </div>
  );
}
