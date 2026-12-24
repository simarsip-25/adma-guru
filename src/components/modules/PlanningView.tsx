import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Award,
  BookOpen,
  CalendarRange,
  Check,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Paperclip,
  Pencil,
  Plus,
  Printer,
  Search,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import {
  CurriculumObjective,
  LessonPlan,
  MasteryCriteria,
  TeacherProfile,
  TeacherWorkspaceData,
} from '../../types';
import { CURRICULUM_TERMS } from '../../lib/curriculum';
import {
  apiDeleteFile,
  apiDownloadFile,
  apiListFiles,
  apiUploadFile,
  isApiMode,
  UploadedFileMeta,
} from '../../lib/api';
import {
  createId,
  formatIndonesianDateLong,
  getPromesMonths,
  getTodayISO,
  isSafeLogoDataUrl,
} from '../../lib/utils';
import { Modal } from '../ui/Modal';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { R2FilesPanel } from './R2FilesPanel';

interface PlanningViewProps {
  teacher: TeacherProfile;
  workspace: TeacherWorkspaceData;
  activePeriodId: string;
  initialTab?: string;
  onUpdateWorkspace: (next: TeacherWorkspaceData) => void;
  onNotify: (msg: string) => void;
}

export function PlanningView({
  teacher,
  workspace,
  activePeriodId,
  initialTab = 'tujuan',
  onUpdateWorkspace,
  onNotify,
}: PlanningViewProps) {
  const terms = CURRICULUM_TERMS[teacher.curriculum];
  const apiEnabled = isApiMode();
  const activePeriod = workspace.periods.find((p) => p.id === activePeriodId);
  const semester = activePeriod?.semester || 'Ganjil';
  const promesMonths = getPromesMonths(semester);

  // Confirm delete state
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    onConfirm: () => void;
  }>({ open: false, title: '', description: '', onConfirm: () => {} });

  // ----- R2 ATTACHMENTS (shared across cards & general archive) -----
  const [r2Files, setR2Files] = useState<UploadedFileMeta[]>([]);
  const [r2Loading, setR2Loading] = useState(false);
  const [uploadingPlanId, setUploadingPlanId] = useState<string | null>(null);
  const cardFileInputRef = useRef<HTMLInputElement>(null);
  const pendingPlanIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!apiEnabled) return;
    let active = true;
    setR2Loading(true);
    apiListFiles().then((res) => {
      if (!active) return;
      setR2Loading(false);
      if (res.ok) setR2Files(res.files);
    });
    return () => {
      active = false;
    };
  }, [apiEnabled]);

  useEffect(() => {
    return () => {
      document.body.classList.remove('printing-lesson-plan');
    };
  }, []);

  const triggerCardUpload = (planId: string) => {
    pendingPlanIdRef.current = planId;
    cardFileInputRef.current?.click();
  };

  const handleCardFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const planId = pendingPlanIdRef.current;
    e.target.value = '';
    pendingPlanIdRef.current = null;
    if (!file || !planId) return;
    setUploadingPlanId(planId);
    const res = await apiUploadFile(file, 'modul', planId);
    setUploadingPlanId(null);
    if (!res.ok) {
      onNotify(res.error);
      return;
    }
    setR2Files((prev) => [res.file, ...prev]);
    onNotify(`Lampiran "${res.file.originalName}" ditautkan ke ${terms.planShort}.`);
  };

  const handleDownloadR2 = async (file: UploadedFileMeta) => {
    const ok = await apiDownloadFile(file);
    if (!ok) onNotify('Gagal mengunduh file dari server.');
  };

  const handleDeleteR2 = async (file: UploadedFileMeta) => {
    const res = await apiDeleteFile(file.id);
    if (!res.ok) {
      onNotify(res.error);
      return;
    }
    setR2Files((prev) => prev.filter((f) => f.id !== file.id));
    onNotify(`File "${file.originalName}" dihapus.`);
  };

  const generalR2Files = useMemo(() => {
    const existingPlanIds = new Set(workspace.lessonPlans.map((p) => p.id));
    return r2Files.filter(
      (f) => !(f.relatedType === 'modul' && f.relatedId && existingPlanIds.has(f.relatedId))
    );
  }, [r2Files, workspace.lessonPlans]);

  const handlePrintPlan = () => {
    document.body.classList.add('printing-lesson-plan');
    const cleanup = () => {
      document.body.classList.remove('printing-lesson-plan');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.requestAnimationFrame(() => {
      window.print();
    });
  };

  const [tab, setTab] = useState<'tujuan' | 'protapromes' | 'modul' | 'kktp'>(
    (['tujuan', 'protapromes', 'modul', 'kktp'].includes(initialTab)
      ? initialTab
      : 'tujuan') as 'tujuan' | 'protapromes' | 'modul' | 'kktp'
  );

  const periodClassrooms = useMemo(
    () => workspace.classrooms.filter((c) => c.periodId === activePeriodId),
    [workspace.classrooms, activePeriodId]
  );

  const periodObjectives = useMemo(
    () =>
      workspace.objectives
        .filter((o) => o.periodId === activePeriodId)
        .sort((a, b) => a.order - b.order),
    [workspace.objectives, activePeriodId]
  );

  const periodPlans = useMemo(
    () => workspace.lessonPlans.filter((p) => p.periodId === activePeriodId),
    [workspace.lessonPlans, activePeriodId]
  );

  const periodCriteria = useMemo(
    () => workspace.masteryCriteria.filter((m) => m.periodId === activePeriodId),
    [workspace.masteryCriteria, activePeriodId]
  );

  const totalJp = useMemo(
    () => periodObjectives.reduce((acc, o) => acc + (Number(o.allocationJp) || 0), 0),
    [periodObjectives]
  );

  const scheduledObjectivesCount = useMemo(
    () =>
      periodObjectives.filter((o) => {
        const entry = workspace.promes.find(
          (p) => p.periodId === activePeriodId && p.objectiveId === o.id
        );
        return (entry?.weeks.length || 0) > 0;
      }).length,
    [periodObjectives, workspace.promes, activePeriodId]
  );

  const linkedAttachmentCount = useMemo(() => {
    const planIds = new Set(periodPlans.map((p) => p.id));
    return r2Files.filter((f) => f.relatedType === 'modul' && f.relatedId && planIds.has(f.relatedId))
      .length;
  }, [periodPlans, r2Files]);

  const avgThreshold = useMemo(() => {
    if (periodCriteria.length === 0) return null;
    const sum = periodCriteria.reduce((acc, m) => acc + (Number(m.threshold) || 0), 0);
    return Math.round(sum / periodCriteria.length);
  }, [periodCriteria]);

  // ----- OBJECTIVE FORM & FILTER -----
  const [objSearch, setObjSearch] = useState('');
  const [objModal, setObjModal] = useState(false);
  const [editingObj, setEditingObj] = useState<CurriculumObjective | null>(null);
  const [oCode, setOCode] = useState('');
  const [oElement, setOElement] = useState('');
  const [oLevel, setOLevel] = useState('');
  const [oTopic, setOTopic] = useState('');
  const [oDesc, setODesc] = useState('');
  const [oJp, setOJp] = useState(4);
  const [oOrder, setOOrder] = useState(1);

  const filteredObjectives = useMemo(() => {
    const q = objSearch.trim().toLowerCase();
    if (!q) return periodObjectives;
    return periodObjectives.filter(
      (o) =>
        o.code.toLowerCase().includes(q) ||
        o.topic.toLowerCase().includes(q) ||
        o.element.toLowerCase().includes(q) ||
        o.description.toLowerCase().includes(q)
    );
  }, [periodObjectives, objSearch]);

  const openObjForm = (obj?: CurriculumObjective) => {
    setEditingObj(obj || null);
    setOCode(obj?.code || '');
    setOElement(obj?.element || '');
    setOLevel(obj?.level || '');
    setOTopic(obj?.topic || '');
    setODesc(obj?.description || '');
    setOJp(obj?.allocationJp ?? 4);
    setOOrder(obj?.order ?? periodObjectives.length + 1);
    setObjModal(true);
  };

  const saveObjective = (e: React.FormEvent) => {
    e.preventDefault();
    if (!oCode.trim() || !oTopic.trim()) return;
    if (editingObj) {
      onUpdateWorkspace({
        ...workspace,
        objectives: workspace.objectives.map((o) =>
          o.id === editingObj.id
            ? {
                ...o,
                code: oCode.trim(),
                element: oElement.trim(),
                level: oLevel.trim(),
                topic: oTopic.trim(),
                description: oDesc.trim(),
                allocationJp: Number(oJp) || 0,
                order: Number(oOrder) || 1,
              }
            : o
        ),
      });
      onNotify(`${terms.codeLabel} ${oCode.trim()} diperbarui.`);
    } else {
      onUpdateWorkspace({
        ...workspace,
        objectives: [
          ...workspace.objectives,
          {
            id: createId('obj'),
            periodId: activePeriodId,
            code: oCode.trim(),
            element: oElement.trim(),
            level: oLevel.trim(),
            topic: oTopic.trim(),
            description: oDesc.trim(),
            allocationJp: Number(oJp) || 0,
            order: Number(oOrder) || periodObjectives.length + 1,
          },
        ],
      });
      onNotify(`${terms.codeLabel} ${oCode.trim()} ditambahkan.`);
    }
    setObjModal(false);
  };

  // ----- PROMES TOGGLE -----
  const togglePromesWeek = (objectiveId: string, weekKey: string) => {
    const existing = workspace.promes.find(
      (p) => p.periodId === activePeriodId && p.objectiveId === objectiveId
    );
    if (!existing) {
      onUpdateWorkspace({
        ...workspace,
        promes: [
          ...workspace.promes,
          { id: createId('prm'), periodId: activePeriodId, objectiveId, weeks: [weekKey] },
        ],
      });
      return;
    }
    const has = existing.weeks.includes(weekKey);
    const nextWeeks = has
      ? existing.weeks.filter((w) => w !== weekKey)
      : [...existing.weeks, weekKey];
    onUpdateWorkspace({
      ...workspace,
      promes: workspace.promes.map((p) =>
        p.id === existing.id ? { ...p, weeks: nextWeeks } : p
      ),
    });
  };

  // ----- LESSON PLAN (MODUL AJAR / RPP) -----
  const [planSearch, setPlanSearch] = useState('');
  const [planClassFilter, setPlanClassFilter] = useState('all');
  const [planModal, setPlanModal] = useState(false);
  const [previewPlan, setPreviewPlan] = useState<LessonPlan | null>(null);
  const [editingPlan, setEditingPlan] = useState<LessonPlan | null>(null);
  const [pTitle, setPTitle] = useState('');
  const [pCode, setPCode] = useState('');
  const [pMeeting, setPMeeting] = useState('Pertemuan 1');
  const [pDuration, setPDuration] = useState(2);
  const [pModel, setPModel] = useState('');
  const [pObjText, setPObjText] = useState('');
  const [pOpen, setPOpen] = useState('');
  const [pCore, setPCore] = useState('');
  const [pClose, setPClose] = useState('');
  const [pAssess, setPAssess] = useState('');
  const [pMedia, setPMedia] = useState('');
  const [pUrl, setPUrl] = useState('');
  const [pClassIds, setPClassIds] = useState<string[]>([]);

  const filteredPlans = useMemo(() => {
    const q = planSearch.trim().toLowerCase();
    return periodPlans.filter((p) => {
      const matchClass =
        planClassFilter === 'all' ||
        p.classroomIds.length === 0 ||
        p.classroomIds.includes(planClassFilter);
      const matchSearch =
        !q ||
        p.title.toLowerCase().includes(q) ||
        p.objectiveCode.toLowerCase().includes(q) ||
        p.learningModel.toLowerCase().includes(q) ||
        p.objectives.toLowerCase().includes(q);
      return matchClass && matchSearch;
    });
  }, [periodPlans, planClassFilter, planSearch]);

  const openPlanForm = (plan?: LessonPlan) => {
    setEditingPlan(plan || null);
    setPTitle(plan?.title || '');
    setPCode(plan?.objectiveCode || periodObjectives[0]?.code || '');
    setPMeeting(plan?.meetingNumber || 'Pertemuan 1');
    setPDuration(plan?.durationJp ?? 2);
    setPModel(plan?.learningModel || '');
    setPObjText(plan?.objectives || '');
    setPOpen(plan?.openingActivity || '');
    setPCore(plan?.coreActivity || '');
    setPClose(plan?.closingActivity || '');
    setPAssess(plan?.assessment || '');
    setPMedia(plan?.mediaResources || '');
    setPUrl(plan?.attachmentUrl || '');
    setPClassIds(plan?.classroomIds || []);
    setPlanModal(true);
  };

  const togglePlanClass = (cid: string) => {
    setPClassIds((prev) =>
      prev.includes(cid) ? prev.filter((id) => id !== cid) : [...prev, cid]
    );
  };

  const savePlan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pTitle.trim()) return;
    const payload: LessonPlan = {
      id: editingPlan?.id || createId('rpp'),
      periodId: activePeriodId,
      title: pTitle.trim(),
      objectiveCode: pCode.trim(),
      classroomIds: pClassIds,
      meetingNumber: pMeeting.trim(),
      durationJp: Number(pDuration) || 2,
      learningModel: pModel.trim(),
      objectives: pObjText.trim(),
      openingActivity: pOpen.trim(),
      coreActivity: pCore.trim(),
      closingActivity: pClose.trim(),
      assessment: pAssess.trim(),
      mediaResources: pMedia.trim(),
      attachmentUrl: pUrl.trim(),
      updatedAt: getTodayISO(),
    };
    onUpdateWorkspace({
      ...workspace,
      lessonPlans: editingPlan
        ? workspace.lessonPlans.map((p) => (p.id === editingPlan.id ? payload : p))
        : [...workspace.lessonPlans, payload],
    });
    onNotify(`${terms.planShort} "${payload.title}" disimpan.`);
    setPlanModal(false);
  };

  // ----- KKTP / KKM -----
  const [critModal, setCritModal] = useState(false);
  const [editingCrit, setEditingCrit] = useState<MasteryCriteria | null>(null);
  const [cCode, setCCode] = useState('');
  const [cLevel, setCLevel] = useState('');
  const [cText, setCText] = useState('');
  const [cThreshold, setCThreshold] = useState(75);
  const [cBelow, setCBelow] = useState('');
  const [cSuff, setCSuff] = useState('');
  const [cGood, setCGood] = useState('');
  const [cExc, setCExc] = useState('');

  const openCritForm = (crit?: MasteryCriteria) => {
    setEditingCrit(crit || null);
    setCCode(crit?.objectiveCode || periodObjectives[0]?.code || '');
    setCLevel(crit?.level || '');
    setCText(crit?.criteriaText || '');
    setCThreshold(crit?.threshold ?? 75);
    setCBelow(crit?.belowNote || 'Belum mencapai, perlu bimbingan/remedial.');
    setCSuff(crit?.sufficientNote || 'Cukup memadai, perlu penguatan di beberapa bagian.');
    setCGood(crit?.goodNote || 'Baik, mencapai target ketercapaian.');
    setCExc(crit?.excellentNote || 'Sangat baik, melampaui target & siap pengayaan.');
    setCritModal(true);
  };

  const saveCrit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cText.trim()) return;
    const payload: MasteryCriteria = {
      id: editingCrit?.id || createId('kktp'),
      periodId: activePeriodId,
      objectiveCode: cCode.trim(),
      level: cLevel.trim(),
      criteriaText: cText.trim(),
      threshold: Number(cThreshold) || 75,
      belowNote: cBelow.trim(),
      sufficientNote: cSuff.trim(),
      goodNote: cGood.trim(),
      excellentNote: cExc.trim(),
    };
    onUpdateWorkspace({
      ...workspace,
      masteryCriteria: editingCrit
        ? workspace.masteryCriteria.map((m) => (m.id === editingCrit.id ? payload : m))
        : [...workspace.masteryCriteria, payload],
    });
    onNotify(`${terms.masteryLabel} berhasil disimpan.`);
    setCritModal(false);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Perangkat Ajar &amp; Perencanaan</h1>
        <p className="text-sm text-slate-500 mt-1">
          Istilah disesuaikan otomatis dengan{' '}
          <span className="font-medium text-slate-700">{terms.name}</span> ({terms.exampleSummary}).
        </p>
      </div>

      {/* Cohesive 4-column interactive summary strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => setTab('tujuan')}
          className={`text-left bg-white border rounded-2xl p-4 sm:p-5 transition-all flex items-start gap-3 ${
            tab === 'tujuan'
              ? 'border-teal-400 shadow-sm'
              : 'border-slate-200 hover:border-teal-200'
          }`}
        >
          <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
            <Target className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500 truncate">{terms.objectiveTabLabel}</p>
            <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-0.5 leading-tight">
              {periodObjectives.length}
            </p>
            <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5 truncate">
              Total {totalJp} JP
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setTab('protapromes')}
          className={`text-left bg-white border rounded-2xl p-4 sm:p-5 transition-all flex items-start gap-3 ${
            tab === 'protapromes'
              ? 'border-sky-400 shadow-sm'
              : 'border-slate-200 hover:border-sky-200'
          }`}
        >
          <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
            <CalendarRange className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Prota &amp; Promes</p>
            <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-0.5 leading-tight">
              {scheduledObjectivesCount}
              <span className="text-base text-slate-400 font-normal">/{periodObjectives.length}</span>
            </p>
            <p className="text-xs text-slate-500 mt-0.5 truncate">Materi terjadwal</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setTab('modul')}
          className={`text-left bg-white border rounded-2xl p-4 sm:p-5 transition-all flex items-start gap-3 ${
            tab === 'modul'
              ? 'border-emerald-400 shadow-sm'
              : 'border-slate-200 hover:border-emerald-200'
          }`}
        >
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <BookOpen className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500 truncate">{terms.planLabel}</p>
            <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-0.5 leading-tight">
              {periodPlans.length}
            </p>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {apiEnabled ? `${linkedAttachmentCount} lampiran R2` : 'Siap cetak A4'}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setTab('kktp')}
          className={`text-left bg-white border rounded-2xl p-4 sm:p-5 transition-all flex items-start gap-3 ${
            tab === 'kktp'
              ? 'border-amber-400 shadow-sm'
              : 'border-slate-200 hover:border-amber-200'
          }`}
        >
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
            <Award className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">{terms.masteryLabel}</p>
            <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-0.5 leading-tight">
              {periodCriteria.length}
            </p>
            <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5 truncate">
              {avgThreshold !== null ? `Rata batas ${avgThreshold}` : 'Belum diatur'}
            </p>
          </div>
        </button>
      </div>

      {/* Segmented tabs */}
      <div className="overflow-x-auto pb-0.5">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
          {(
            [
              ['tujuan', terms.objectiveTabLabel],
              ['protapromes', 'Prota & Promes'],
              ['modul', terms.planLabel],
              ['kktp', terms.masteryLabel],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`px-3.5 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                tab === key
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB: CP/TP/ATP or KI/KD/Silabus */}
      {tab === 'tujuan' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/60 flex flex-col gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">{terms.objectiveFullTitle}</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {filteredObjectives.length} entri · Total alokasi{' '}
                  <span className="font-mono tabular-nums font-semibold text-slate-700">{totalJp} JP</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => openObjForm()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-teal-700 rounded-xl hover:bg-teal-800 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                Tambah {terms.codeLabel}
              </button>
            </div>

            {periodObjectives.length > 0 && (
              <div className="relative max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={objSearch}
                  onChange={(e) => setObjSearch(e.target.value)}
                  placeholder={`Cari kode ${terms.codeLabel}, elemen, atau topik...`}
                  className="w-full pl-9 pr-8 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
                {objSearch && (
                  <button
                    type="button"
                    onClick={() => setObjSearch('')}
                    className="p-1 text-slate-400 hover:text-slate-700 absolute right-2 top-1/2 -translate-y-1/2"
                    aria-label="Hapus pencarian"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}
          </div>

          {filteredObjectives.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center mx-auto">
                <Target className="w-6 h-6" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-800">
                  {periodObjectives.length === 0
                    ? `Belum ada data ${terms.objectiveTabLabel}.`
                    : `Tidak ada ${terms.codeLabel} yang cocok dengan pencarian.`}
                </p>
                <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                  Susun alur materi dan alokasi JP agar terhubung otomatis ke Prota, Promes, dan Jurnal.
                </p>
              </div>
              {periodObjectives.length === 0 && (
                <button
                  type="button"
                  onClick={() => openObjForm()}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-teal-700 rounded-xl hover:bg-teal-800"
                >
                  <Plus className="w-4 h-4" />
                  Tambah {terms.codeLabel} Pertama
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Mobile card list */}
              <div className="md:hidden divide-y divide-slate-100">
                {filteredObjectives.map((obj) => (
                  <div key={obj.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-xs flex flex-wrap items-center gap-x-2 text-slate-500">
                        <span className="font-mono tabular-nums font-semibold text-teal-800">
                          {obj.order}. {obj.code}
                        </span>
                        {obj.element && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{obj.element}</span>
                          </>
                        )}
                      </div>
                      <span className="text-xs font-mono tabular-nums font-semibold text-slate-800 shrink-0">
                        {obj.allocationJp} JP
                      </span>
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{obj.topic}</p>
                      {obj.description && (
                        <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                          {obj.description}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => openObjForm(obj)}
                        className="inline-flex items-center gap-1 min-h-[38px] px-3 text-xs font-medium text-slate-700 bg-slate-50 rounded-lg"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmState({
                            open: true,
                            title: `Hapus ${terms.codeLabel} ${obj.code}?`,
                            description: `Topik "${obj.topic}" akan dihapus dari daftar ${terms.objectiveTabLabel} dan matriks Promes.`,
                            onConfirm: () => {
                              onUpdateWorkspace({
                                ...workspace,
                                objectives: workspace.objectives.filter((x) => x.id !== obj.id),
                                promes: workspace.promes.filter((p) => p.objectiveId !== obj.id),
                              });
                              onNotify(`${obj.code} dihapus.`);
                            },
                          })
                        }
                        className="inline-flex items-center gap-1 min-h-[38px] px-3 text-xs font-medium text-rose-700 bg-rose-50 rounded-lg"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Hapus
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="px-5 py-3 w-12">Urut</th>
                      <th className="px-4 py-3">{terms.codeLabel}</th>
                      <th className="px-4 py-3">{terms.elementLabel}</th>
                      <th className="px-4 py-3">Materi &amp; Deskripsi</th>
                      <th className="px-4 py-3 text-right">JP</th>
                      <th className="px-5 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredObjectives.map((obj) => (
                      <tr key={obj.id} className="hover:bg-slate-50/70 align-top transition-colors">
                        <td className="px-5 py-3 font-mono tabular-nums text-slate-500">{obj.order}</td>
                        <td className="px-4 py-3 font-mono font-semibold text-teal-800 whitespace-nowrap">
                          {obj.code}
                        </td>
                        <td className="px-4 py-3 text-slate-600">{obj.element || '-'}</td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">{obj.topic}</p>
                          {obj.description && (
                            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                              {obj.description}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-slate-800 whitespace-nowrap">
                          {obj.allocationJp} JP
                        </td>
                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openObjForm(obj)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
                            aria-label={`Edit ${obj.code}`}
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmState({
                                open: true,
                                title: `Hapus ${terms.codeLabel} ${obj.code}?`,
                                description: `Topik "${obj.topic}" akan dihapus dari daftar ${terms.objectiveTabLabel} dan matriks Promes.`,
                                onConfirm: () => {
                                  onUpdateWorkspace({
                                    ...workspace,
                                    objectives: workspace.objectives.filter((x) => x.id !== obj.id),
                                    promes: workspace.promes.filter((p) => p.objectiveId !== obj.id),
                                  });
                                  onNotify(`${obj.code} dihapus.`);
                                },
                              })
                            }
                            className="p-1.5 text-slate-500 hover:text-rose-700 rounded-lg hover:bg-rose-50"
                            aria-label={`Hapus ${obj.code}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB: PROTA & PROMES */}
      {tab === 'protapromes' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Program Tahunan (Prota) — Ringkasan Alokasi JP
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Otomatis disusun dari daftar {terms.objectiveTabLabel} aktif.
                </p>
              </div>
              <span className="text-sm font-mono tabular-nums font-semibold text-teal-800 shrink-0">
                Total: {totalJp} JP
              </span>
            </div>

            {periodObjectives.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Tambahkan materi pada tab {terms.objectiveTabLabel} untuk menampilkan Prota &amp; Promes.
              </div>
            ) : (
              <>
                {/* Mobile card view */}
                <div className="md:hidden divide-y divide-slate-100">
                  {periodObjectives.map((obj) => (
                    <div key={obj.id} className="p-4 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-mono font-semibold text-teal-800">
                          {obj.code}
                          {obj.level && (
                            <span className="font-sans font-normal text-slate-500">
                              {' '}
                              · {obj.level}
                            </span>
                          )}
                        </p>
                        <p className="text-sm font-medium text-slate-900 mt-0.5">{obj.topic}</p>
                      </div>
                      <span className="text-sm font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                        {obj.allocationJp} JP
                      </span>
                    </div>
                  ))}
                </div>

                {/* Desktop table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                      <tr>
                        <th className="px-5 py-2.5">{terms.codeLabel}</th>
                        <th className="px-4 py-2.5">Materi Pokok</th>
                        <th className="px-4 py-2.5">{terms.levelLabel}</th>
                        <th className="px-5 py-2.5 text-right">Alokasi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {periodObjectives.map((obj) => (
                        <tr key={obj.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-2.5 font-mono font-medium text-teal-800">
                            {obj.code}
                          </td>
                          <td className="px-4 py-2.5 text-slate-900">{obj.topic}</td>
                          <td className="px-4 py-2.5 text-slate-600">{obj.level || '-'}</td>
                          <td className="px-5 py-2.5 text-right font-mono tabular-nums font-medium text-slate-900">
                            {obj.allocationJp} JP
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Program Semester (Promes) — {semester}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Ketuk kotak minggu (1–4) untuk menandai jadwal pelaksanaan · geser tabel ke kanan di layar kecil.
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums font-medium text-sky-800 shrink-0">
                {scheduledObjectivesCount} dari {periodObjectives.length} materi terjadwal
              </span>
            </div>

            {periodObjectives.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">Belum ada materi.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th
                        className="px-3.5 sm:px-4 py-2.5 sticky left-0 bg-slate-50 z-10 min-w-[160px] sm:min-w-[220px] border-r border-slate-200"
                        rowSpan={2}
                      >
                        Materi ({terms.codeLabel})
                      </th>
                      <th className="px-2 py-2.5 text-center border-r border-slate-200" rowSpan={2}>
                        JP
                      </th>
                      <th className="px-2 py-2.5 text-center border-r border-slate-200" rowSpan={2}>
                        Mg
                      </th>
                      {promesMonths.map((m, idx) => (
                        <th
                          key={m.key}
                          colSpan={4}
                          className={`px-2 py-1.5 text-center font-semibold ${
                            idx > 0 ? 'border-l border-slate-200' : ''
                          } ${idx % 2 === 1 ? 'bg-slate-100/60' : ''}`}
                        >
                          {m.label}
                        </th>
                      ))}
                    </tr>
                    <tr className="border-t border-slate-200">
                      {promesMonths.map((m, idx) =>
                        [1, 2, 3, 4].map((w) => (
                          <th
                            key={`${m.key}-W${w}`}
                            className={`py-1.5 px-1 text-center font-mono font-normal text-slate-500 min-w-[40px] sm:min-w-[36px] ${
                              idx > 0 && w === 1 ? 'border-l border-slate-200' : ''
                            } ${idx % 2 === 1 ? 'bg-slate-100/60' : ''}`}
                          >
                            {w}
                          </th>
                        ))
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {periodObjectives.map((obj) => {
                      const entry = workspace.promes.find(
                        (p) => p.periodId === activePeriodId && p.objectiveId === obj.id
                      );
                      const weeks = entry?.weeks || [];
                      return (
                        <tr key={obj.id} className="hover:bg-slate-50/50">
                          <td className="px-3.5 sm:px-4 py-2.5 sticky left-0 bg-white z-10 border-r border-slate-100">
                            <span className="font-mono font-semibold text-teal-800 block sm:inline sm:mr-1.5">
                              {obj.code}
                            </span>
                            <span className="text-slate-800 leading-snug">{obj.topic}</span>
                          </td>
                          <td className="px-2 py-2.5 text-center font-mono tabular-nums text-slate-700 border-r border-slate-100">
                            {obj.allocationJp}
                          </td>
                          <td
                            className={`px-2 py-2.5 text-center font-mono tabular-nums font-semibold border-r border-slate-100 ${
                              weeks.length > 0 ? 'text-teal-700' : 'text-slate-400'
                            }`}
                          >
                            {weeks.length}
                          </td>
                          {promesMonths.map((m, idx) =>
                            [1, 2, 3, 4].map((w) => {
                              const wk = `${m.key}-W${w}`;
                              const checked = weeks.includes(wk);
                              return (
                                <td
                                  key={wk}
                                  className={`p-1 text-center ${
                                    idx > 0 && w === 1 ? 'border-l border-slate-200/80' : ''
                                  } ${idx % 2 === 1 ? 'bg-slate-50/50' : ''}`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => togglePromesWeek(obj.id, wk)}
                                    title={`${obj.code} · ${m.label} Minggu ${w}`}
                                    aria-pressed={checked}
                                    aria-label={`${obj.code} ${m.label} minggu ${w} ${checked ? 'aktif' : 'kosong'}`}
                                    className={`w-9 h-9 sm:w-8 sm:h-8 rounded-lg inline-flex items-center justify-center transition-colors ${
                                      checked
                                        ? 'bg-teal-700 text-white hover:bg-teal-800 shadow-xs'
                                        : 'bg-slate-100 text-transparent hover:bg-slate-200'
                                    }`}
                                  >
                                    <Check className="w-4 h-4 stroke-[2.5]" />
                                  </button>
                                </td>
                              );
                            })
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: MODUL AJAR / RPP */}
      {tab === 'modul' && (
        <div className="space-y-4">
          {apiEnabled && (
            <input
              ref={cardFileInputRef}
              type="file"
              accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt,.png,.jpg,.jpeg,.webp"
              className="hidden"
              onChange={handleCardFileSelected}
            />
          )}

          <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
              <div className="relative flex-1 sm:max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={planSearch}
                  onChange={(e) => setPlanSearch(e.target.value)}
                  placeholder={`Cari judul atau kode ${terms.planShort}...`}
                  className="w-full pl-9 pr-8 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
                {planSearch && (
                  <button
                    type="button"
                    onClick={() => setPlanSearch('')}
                    className="p-1 text-slate-400 hover:text-slate-700 absolute right-2 top-1/2 -translate-y-1/2"
                    aria-label="Hapus pencarian"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              {periodClassrooms.length > 0 && (
                <select
                  value={planClassFilter}
                  onChange={(e) => setPlanClassFilter(e.target.value)}
                  aria-label="Filter kelas modul ajar"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                >
                  <option value="all">Semua Kelas</option>
                  {periodClassrooms.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <button
              type="button"
              onClick={() => openPlanForm()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-teal-700 rounded-xl hover:bg-teal-800 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Buat {terms.planShort}
            </button>
          </div>

          {filteredPlans.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto">
                <BookOpen className="w-6 h-6" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-800">
                  {periodPlans.length === 0
                    ? `Belum ada dokumen ${terms.planLabel}.`
                    : `Tidak ada ${terms.planLabel} yang cocok dengan filter.`}
                </p>
                <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                  Buat rencana pertemuan lengkap dengan tujuan, langkah pembelajaran, asesmen, dan lampiran R2.
                </p>
              </div>
              {periodPlans.length === 0 && (
                <button
                  type="button"
                  onClick={() => openPlanForm()}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-teal-700 rounded-xl hover:bg-teal-800"
                >
                  <Plus className="w-4 h-4" />
                  Buat {terms.planShort} Pertama
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredPlans.map((plan) => {
                const clsNames = plan.classroomIds
                  .map((id) => periodClassrooms.find((c) => c.id === id)?.name)
                  .filter(Boolean)
                  .join(', ');
                const linkedFiles = r2Files.filter(
                  (f) => f.relatedType === 'modul' && f.relatedId === plan.id
                );
                return (
                  <article
                    key={plan.id}
                    className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col hover:border-teal-300 transition-colors"
                  >
                    <div className="px-5 py-3 bg-slate-50/70 border-b border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-500">
                      <div className="flex flex-wrap items-center gap-x-2 min-w-0">
                        {plan.objectiveCode && (
                          <span className="font-mono text-teal-800 font-semibold">
                            {plan.objectiveCode}
                          </span>
                        )}
                        <span>{plan.meetingNumber}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{plan.durationJp} JP</span>
                      </div>
                      {(linkedFiles.length > 0 || plan.attachmentUrl) && (
                        <span className="inline-flex items-center gap-1 font-medium text-emerald-700 shrink-0">
                          <Paperclip className="w-3.5 h-3.5" />
                          {linkedFiles.length + (plan.attachmentUrl ? 1 : 0)}
                        </span>
                      )}
                    </div>

                    <div className="p-5 flex flex-col flex-1">
                      <h3 className="text-base font-semibold text-slate-900">{plan.title}</h3>
                      <p className="text-xs text-slate-600 mt-2 line-clamp-2 leading-relaxed flex-1">
                        {plan.objectives || plan.coreActivity || 'Belum ada ringkasan tujuan.'}
                      </p>

                      {linkedFiles.length > 0 && (
                        <div className="mt-3 pt-2.5 border-t border-slate-100 space-y-1.5">
                          {linkedFiles.map((f) => (
                            <div
                              key={f.id}
                              className="flex items-center justify-between gap-2 text-xs text-slate-700"
                            >
                              <button
                                type="button"
                                onClick={() => handleDownloadR2(f)}
                                className="flex items-center gap-1.5 min-w-0 text-left hover:text-teal-700"
                                title={`Unduh ${f.originalName}`}
                              >
                                <FileText className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                                <span className="truncate">{f.originalName}</span>
                              </button>
                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleDownloadR2(f)}
                                  className="p-1 text-slate-400 hover:text-teal-700 rounded"
                                  title="Unduh lampiran"
                                  aria-label={`Unduh ${f.originalName}`}
                                >
                                  <Download className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmState({
                                      open: true,
                                      title: `Hapus lampiran "${f.originalName}"?`,
                                      description:
                                        'File ini akan dihapus permanen dari penyimpanan Cloudflare R2.',
                                      onConfirm: () => {
                                        void handleDeleteR2(f);
                                      },
                                    })
                                  }
                                  className="p-1 text-slate-400 hover:text-rose-700 rounded"
                                  title="Hapus lampiran"
                                  aria-label={`Hapus ${f.originalName}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                        <span className="text-slate-500 truncate">
                          {clsNames ? `Kelas ${clsNames}` : plan.learningModel || 'Semua kelas'}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          {apiEnabled && (
                            <button
                              type="button"
                              disabled={uploadingPlanId === plan.id}
                              onClick={() => triggerCardUpload(plan.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-lg disabled:opacity-50 whitespace-nowrap"
                              title="Unggah lampiran langsung ke kartu ini (R2)"
                            >
                              <Paperclip className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">
                                {uploadingPlanId === plan.id ? 'Unggah…' : 'Lampiran'}
                              </span>
                            </button>
                          )}
                          {plan.attachmentUrl && (
                            <a
                              href={plan.attachmentUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="p-1.5 text-slate-500 hover:text-teal-700 rounded-lg hover:bg-slate-100"
                              title="Buka tautan lampiran"
                            >
                              <ExternalLink className="w-4 h-4" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => setPreviewPlan(plan)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
                            title="Pratinjau & cetak"
                            aria-label={`Pratinjau ${plan.title}`}
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openPlanForm(plan)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
                            title="Edit"
                            aria-label={`Edit ${plan.title}`}
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmState({
                                open: true,
                                title: `Hapus ${terms.planShort} "${plan.title}"?`,
                                description: `Dokumen ${terms.planLabel} ini akan dihapus dari semester aktif.`,
                                onConfirm: () => {
                                  onUpdateWorkspace({
                                    ...workspace,
                                    lessonPlans: workspace.lessonPlans.filter(
                                      (x) => x.id !== plan.id
                                    ),
                                  });
                                  onNotify(`${terms.planShort} dihapus.`);
                                },
                              })
                            }
                            className="p-1.5 text-slate-500 hover:text-rose-700 rounded-lg hover:bg-rose-50"
                            title="Hapus"
                            aria-label={`Hapus ${plan.title}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          <R2FilesPanel
            onNotify={onNotify}
            files={generalR2Files}
            loading={r2Loading}
            onFilesChange={setR2Files}
            title="Arsip File Umum (Cloudflare R2)"
            subtitle="Unggah bahan ajar umum atau gunakan tombol Lampiran pada tiap kartu Modul/RPP di atas untuk menautkan file langsung."
          />
        </div>
      )}

      {/* TAB: KKTP / KKM */}
      {tab === 'kktp' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">{terms.masteryFull}</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Standar batas ketuntasan dan deskripsi interval pencapaian siswa.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openCritForm()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-teal-700 rounded-xl hover:bg-teal-800 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Tambah {terms.masteryLabel}
            </button>
          </div>
          {periodCriteria.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center mx-auto">
                <Award className="w-6 h-6" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-800">
                  Belum ada kriteria {terms.masteryLabel} yang dicatat.
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Tambahkan batas ketuntasan dan deskripsi interval agar siap digunakan saat penilaian.
                </p>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {periodCriteria.map((m) => {
                const lowerCut = Math.max(m.threshold - 10, 0);
                return (
                  <div key={m.id} className="p-5 flex flex-col gap-4">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2">
                          <span className="font-mono font-semibold text-teal-800">
                            {m.objectiveCode || 'Umum'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{m.level || 'Semua tingkat'}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums font-semibold text-slate-800">
                            Batas Tuntas: {m.threshold}
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-slate-900 mt-1">{m.criteriaText}</p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openCritForm(m)}
                          className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
                          aria-label={`Edit ${terms.masteryLabel}`}
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmState({
                              open: true,
                              title: `Hapus kriteria ${terms.masteryLabel}?`,
                              description: `Kriteria "${m.criteriaText}" akan dihapus dari semester aktif.`,
                              onConfirm: () => {
                                onUpdateWorkspace({
                                  ...workspace,
                                  masteryCriteria: workspace.masteryCriteria.filter(
                                    (x) => x.id !== m.id
                                  ),
                                });
                                onNotify(`${terms.masteryLabel} dihapus.`);
                              },
                            })
                          }
                          className="p-1.5 text-slate-500 hover:text-rose-700 rounded-lg hover:bg-rose-50"
                          aria-label={`Hapus ${terms.masteryLabel}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                      <div className="rounded-xl bg-rose-50/70 border border-rose-100 p-3">
                        <p className="font-semibold text-rose-800 flex items-center justify-between gap-2">
                          <span>Belum Tuntas</span>
                          <span className="font-mono tabular-nums">&lt; {lowerCut}</span>
                        </p>
                        <p className="text-slate-700 mt-1 leading-relaxed">{m.belowNote}</p>
                      </div>
                      <div className="rounded-xl bg-amber-50/70 border border-amber-100 p-3">
                        <p className="font-semibold text-amber-800 flex items-center justify-between gap-2">
                          <span>Cukup</span>
                          <span className="font-mono tabular-nums">
                            {lowerCut}–{Math.max(m.threshold - 1, 0)}
                          </span>
                        </p>
                        <p className="text-slate-700 mt-1 leading-relaxed">{m.sufficientNote}</p>
                      </div>
                      <div className="rounded-xl bg-teal-50/70 border border-teal-100 p-3">
                        <p className="font-semibold text-teal-800 flex items-center justify-between gap-2">
                          <span>Baik</span>
                          <span className="font-mono tabular-nums">{m.threshold}–89</span>
                        </p>
                        <p className="text-slate-700 mt-1 leading-relaxed">{m.goodNote}</p>
                      </div>
                      <div className="rounded-xl bg-emerald-50/70 border border-emerald-100 p-3">
                        <p className="font-semibold text-emerald-800 flex items-center justify-between gap-2">
                          <span>Sangat Baik</span>
                          <span className="font-mono tabular-nums">90–100</span>
                        </p>
                        <p className="text-slate-700 mt-1 leading-relaxed">{m.excellentNote}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MODAL: OBJECTIVE */}
      <Modal
        open={objModal}
        onClose={() => setObjModal(false)}
        title={editingObj ? `Edit ${terms.codeLabel}` : `Tambah ${terms.codeLabel}`}
        maxWidth="max-w-lg"
      >
        <form onSubmit={saveObjective} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                {terms.codeLabel}
              </label>
              <input
                type="text"
                required
                value={oCode}
                onChange={(e) => setOCode(e.target.value)}
                placeholder={terms.codePlaceholder}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Urutan</label>
              <input
                type="number"
                min={1}
                value={oOrder}
                onChange={(e) => setOOrder(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Alokasi JP</label>
              <input
                type="number"
                min={1}
                value={oJp}
                onChange={(e) => setOJp(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                {terms.elementLabel}
              </label>
              <input
                type="text"
                value={oElement}
                onChange={(e) => setOElement(e.target.value)}
                placeholder={terms.elementPlaceholder}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                {terms.levelLabel}
              </label>
              <input
                type="text"
                value={oLevel}
                onChange={(e) => setOLevel(e.target.value)}
                placeholder={terms.levelPlaceholder}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Materi Pokok / Topik
            </label>
            <input
              type="text"
              required
              value={oTopic}
              onChange={(e) => setOTopic(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Deskripsi Lengkap
            </label>
            <textarea
              rows={3}
              value={oDesc}
              onChange={(e) => setODesc(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setObjModal(false)}
              className="px-4 py-2 text-sm border border-slate-300 rounded-lg"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
            >
              Simpan
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: LESSON PLAN FORM */}
      <Modal
        open={planModal}
        onClose={() => setPlanModal(false)}
        title={editingPlan ? `Edit ${terms.planLabel}` : `Buat ${terms.planLabel}`}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={savePlan} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Judul {terms.planLabel}
              </label>
              <input
                type="text"
                required
                value={pTitle}
                onChange={(e) => setPTitle(e.target.value)}
                placeholder={terms.planPlaceholder}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                {terms.codeLabel} Terkait
              </label>
              <input
                type="text"
                list="planning-objective-codes"
                value={pCode}
                onChange={(e) => setPCode(e.target.value)}
                placeholder={terms.codePlaceholder}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
              <datalist id="planning-objective-codes">
                {periodObjectives.map((o) => (
                  <option key={o.id} value={o.code}>
                    {o.topic}
                  </option>
                ))}
              </datalist>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Pertemuan</label>
                <input
                  type="text"
                  value={pMeeting}
                  onChange={(e) => setPMeeting(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">JP</label>
                <input
                  type="number"
                  min={1}
                  value={pDuration}
                  onChange={(e) => setPDuration(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Model / Metode Pembelajaran
              </label>
              <input
                type="text"
                value={pModel}
                onChange={(e) => setPModel(e.target.value)}
                placeholder="Mis. Problem Based Learning / Discovery Learning"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            {periodClassrooms.length > 0 && (
              <div className="sm:col-span-2">
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Target Kelas
                </label>
                <div className="flex flex-wrap gap-2">
                  {periodClassrooms.map((c) => {
                    const active = pClassIds.includes(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => togglePlanClass(c.id)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                          active
                            ? 'border-teal-700 bg-teal-50 text-teal-800'
                            : 'border-slate-300 bg-white text-slate-600'
                        }`}
                      >
                        {c.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Tujuan Pembelajaran
            </label>
            <textarea
              rows={2}
              value={pObjText}
              onChange={(e) => setPObjText(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Kegiatan Pendahuluan
            </label>
            <textarea
              rows={2}
              value={pOpen}
              onChange={(e) => setPOpen(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Kegiatan Inti</label>
            <textarea
              rows={3}
              value={pCore}
              onChange={(e) => setPCore(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Kegiatan Penutup
            </label>
            <textarea
              rows={2}
              value={pClose}
              onChange={(e) => setPClose(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Asesmen / Penilaian
              </label>
              <textarea
                rows={2}
                value={pAssess}
                onChange={(e) => setPAssess(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Media &amp; Sumber Belajar
              </label>
              <textarea
                rows={2}
                value={pMedia}
                onChange={(e) => setPMedia(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Tautan Dokumen/Lampiran (Opsional)
            </label>
            <input
              type="url"
              value={pUrl}
              onChange={(e) => setPUrl(e.target.value)}
              placeholder="https://drive.google.com/..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setPlanModal(false)}
              className="px-4 py-2 text-sm border border-slate-300 rounded-lg"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
            >
              Simpan {terms.planShort}
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: PREVIEW PLAN */}
      <Modal
        open={Boolean(previewPlan)}
        onClose={() => setPreviewPlan(null)}
        title={previewPlan?.title || ''}
        subtitle={`${terms.planLabel} · ${previewPlan?.meetingNumber || ''} · ${previewPlan?.durationJp || 0} JP`}
        maxWidth="max-w-2xl"
      >
        {previewPlan &&
          (() => {
            const previewFiles = r2Files.filter(
              (f) => f.relatedType === 'modul' && f.relatedId === previewPlan.id
            );
            const previewClasses = previewPlan.classroomIds
              .map((id) => periodClassrooms.find((c) => c.id === id)?.name)
              .filter(Boolean)
              .join(', ');
            return (
              <div className="space-y-4 text-sm text-slate-700">
                <div className="grid grid-cols-2 gap-3 text-xs border-b border-slate-100 pb-3">
                  <div>
                    <span className="text-slate-500">Mata Pelajaran:</span>{' '}
                    <span className="font-medium text-slate-900">{teacher.subject}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">{terms.codeLabel}:</span>{' '}
                    <span className="font-mono font-medium text-teal-800">
                      {previewPlan.objectiveCode || '-'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Kelas:</span>{' '}
                    <span className="font-medium text-slate-900">
                      {previewClasses || 'Semua kelas'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Model Belajar:</span>{' '}
                    <span className="font-medium text-slate-900">
                      {previewPlan.learningModel || '-'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Diperbarui:</span>{' '}
                    <span className="font-mono tabular-nums">{previewPlan.updatedAt}</span>
                  </div>
                </div>
                <div>
                  <h4 className="font-semibold text-slate-900 mb-1">Tujuan Pembelajaran</h4>
                  <p className="whitespace-pre-line">{previewPlan.objectives || '-'}</p>
                </div>
                <div>
                  <h4 className="font-semibold text-slate-900 mb-1">Kegiatan Pendahuluan</h4>
                  <p className="whitespace-pre-line">{previewPlan.openingActivity || '-'}</p>
                </div>
                <div>
                  <h4 className="font-semibold text-slate-900 mb-1">Kegiatan Inti</h4>
                  <p className="whitespace-pre-line">{previewPlan.coreActivity || '-'}</p>
                </div>
                <div>
                  <h4 className="font-semibold text-slate-900 mb-1">Kegiatan Penutup</h4>
                  <p className="whitespace-pre-line">{previewPlan.closingActivity || '-'}</p>
                </div>
                <div>
                  <h4 className="font-semibold text-slate-900 mb-1">Asesmen</h4>
                  <p className="whitespace-pre-line">{previewPlan.assessment || '-'}</p>
                </div>
                <div>
                  <h4 className="font-semibold text-slate-900 mb-1">Media &amp; Sumber</h4>
                  <p className="whitespace-pre-line">{previewPlan.mediaResources || '-'}</p>
                </div>
                {previewFiles.length > 0 && (
                  <div>
                    <h4 className="font-semibold text-slate-900 mb-1.5">Lampiran File (R2)</h4>
                    <ul className="space-y-1 text-xs">
                      {previewFiles.map((f) => (
                        <li key={f.id}>
                          <button
                            type="button"
                            onClick={() => handleDownloadR2(f)}
                            className="inline-flex items-center gap-1.5 text-teal-800 hover:underline"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            {f.originalName}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={handlePrintPlan}
                    className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
                  >
                    <Printer className="w-4 h-4" />
                    Cetak Dokumen
                  </button>
                </div>
              </div>
            );
          })()}
      </Modal>

      {/* ISOLATED A4 PRINT SHEET (rendered outside #root so only this plan prints) */}
      {previewPlan &&
        createPortal(
          <article className="print-plan-sheet bg-white text-slate-900 text-xs leading-relaxed space-y-5">
            <header className="border-b-2 border-slate-900 pb-4">
              <div className="flex items-center justify-center gap-4">
                {teacher.schoolLogoUrl && isSafeLogoDataUrl(teacher.schoolLogoUrl) && (
                  <img
                    src={teacher.schoolLogoUrl}
                    alt={`Logo ${teacher.schoolName}`}
                    className="w-14 h-14 object-contain shrink-0"
                  />
                )}
                <div className="text-center">
                  <h2 className="text-xl font-bold tracking-tight uppercase">{teacher.schoolName}</h2>
                  {teacher.schoolAddress && (
                    <p className="text-xs text-slate-600 mt-1">{teacher.schoolAddress}</p>
                  )}
                </div>
              </div>
              <h3 className="text-base font-semibold mt-3 uppercase text-center">{terms.planLabel}</h3>
              <p className="text-sm font-medium text-slate-800 mt-0.5 text-center">{previewPlan.title}</p>
            </header>

            <section className="grid grid-cols-2 gap-x-8 gap-y-1.5 text-xs">
              <div className="flex gap-2">
                <span className="w-32 text-slate-600 shrink-0">Mata Pelajaran</span>
                <span>
                  : <strong>{teacher.subject}</strong>
                </span>
              </div>
              <div className="flex gap-2">
                <span className="w-32 text-slate-600 shrink-0">Kurikulum</span>
                <span>: {terms.name}</span>
              </div>
              <div className="flex gap-2">
                <span className="w-32 text-slate-600 shrink-0">Guru Pengampu</span>
                <span>: {teacher.name}</span>
              </div>
              <div className="flex gap-2">
                <span className="w-32 text-slate-600 shrink-0">Tahun / Semester</span>
                <span className="font-mono tabular-nums">: {activePeriod?.label || '-'}</span>
              </div>
              <div className="flex gap-2">
                <span className="w-32 text-slate-600 shrink-0">{terms.codeLabel}</span>
                <span className="font-mono">: {previewPlan.objectiveCode || '-'}</span>
              </div>
              <div className="flex gap-2">
                <span className="w-32 text-slate-600 shrink-0">Kelas</span>
                <span>
                  :{' '}
                  {previewPlan.classroomIds
                    .map((id) => periodClassrooms.find((c) => c.id === id)?.name)
                    .filter(Boolean)
                    .join(', ') || 'Semua kelas'}
                </span>
              </div>
              <div className="flex gap-2">
                <span className="w-32 text-slate-600 shrink-0">Pertemuan / JP</span>
                <span>
                  : {previewPlan.meetingNumber} ({previewPlan.durationJp} JP)
                </span>
              </div>
              <div className="flex gap-2">
                <span className="w-32 text-slate-600 shrink-0">Model Belajar</span>
                <span>: {previewPlan.learningModel || '-'}</span>
              </div>
            </section>

            <table className="w-full border-collapse border border-slate-400 text-xs">
              <tbody>
                <tr>
                  <th className="border border-slate-400 bg-slate-50 px-3 py-2 text-left align-top w-44">
                    Tujuan Pembelajaran
                  </th>
                  <td className="border border-slate-400 px-3 py-2 whitespace-pre-line">
                    {previewPlan.objectives || '-'}
                  </td>
                </tr>
                <tr>
                  <th className="border border-slate-400 bg-slate-50 px-3 py-2 text-left align-top">
                    Kegiatan Pendahuluan
                  </th>
                  <td className="border border-slate-400 px-3 py-2 whitespace-pre-line">
                    {previewPlan.openingActivity || '-'}
                  </td>
                </tr>
                <tr>
                  <th className="border border-slate-400 bg-slate-50 px-3 py-2 text-left align-top">
                    Kegiatan Inti
                  </th>
                  <td className="border border-slate-400 px-3 py-2 whitespace-pre-line">
                    {previewPlan.coreActivity || '-'}
                  </td>
                </tr>
                <tr>
                  <th className="border border-slate-400 bg-slate-50 px-3 py-2 text-left align-top">
                    Kegiatan Penutup
                  </th>
                  <td className="border border-slate-400 px-3 py-2 whitespace-pre-line">
                    {previewPlan.closingActivity || '-'}
                  </td>
                </tr>
                <tr>
                  <th className="border border-slate-400 bg-slate-50 px-3 py-2 text-left align-top">
                    Asesmen / Penilaian
                  </th>
                  <td className="border border-slate-400 px-3 py-2 whitespace-pre-line">
                    {previewPlan.assessment || '-'}
                  </td>
                </tr>
                <tr>
                  <th className="border border-slate-400 bg-slate-50 px-3 py-2 text-left align-top">
                    Media &amp; Sumber Belajar
                  </th>
                  <td className="border border-slate-400 px-3 py-2 whitespace-pre-line">
                    {previewPlan.mediaResources || '-'}
                  </td>
                </tr>
                {(previewPlan.attachmentUrl ||
                  r2Files.some(
                    (f) => f.relatedType === 'modul' && f.relatedId === previewPlan.id
                  )) && (
                  <tr>
                    <th className="border border-slate-400 bg-slate-50 px-3 py-2 text-left align-top">
                      Lampiran
                    </th>
                    <td className="border border-slate-400 px-3 py-2 space-y-0.5">
                      {r2Files
                        .filter((f) => f.relatedType === 'modul' && f.relatedId === previewPlan.id)
                        .map((f) => (
                          <div key={f.id}>{f.originalName}</div>
                        ))}
                      {previewPlan.attachmentUrl && <div>{previewPlan.attachmentUrl}</div>}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>

            <footer className="pt-8 grid grid-cols-2 gap-8 text-xs text-slate-900">
              <div>
                <p>Mengetahui,</p>
                <p>Kepala Sekolah</p>
                <div className="h-16" />
                <p className="font-semibold underline">
                  {teacher.principalName || '_________________________'}
                </p>
                <p className="font-mono tabular-nums mt-0.5">
                  NIP. {teacher.principalNip || '-'}
                </p>
              </div>
              <div className="justify-self-end text-left">
                <p>
                  {teacher.city || 'Indonesia'}, {formatIndonesianDateLong(getTodayISO())}
                </p>
                <p>Guru Mata Pelajaran</p>
                <div className="h-16" />
                <p className="font-semibold underline">{teacher.name}</p>
                <p className="font-mono tabular-nums mt-0.5">NIP. {teacher.nip || '-'}</p>
              </div>
            </footer>
          </article>,
          document.body
        )}

      {/* MODAL: KKTP */}
      <Modal
        open={critModal}
        onClose={() => setCritModal(false)}
        title={editingCrit ? `Edit ${terms.masteryLabel}` : `Tambah ${terms.masteryLabel}`}
        maxWidth="max-w-lg"
      >
        <form onSubmit={saveCrit} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                {terms.codeLabel}
              </label>
              <input
                type="text"
                list="kktp-objective-codes"
                value={cCode}
                onChange={(e) => setCCode(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
              <datalist id="kktp-objective-codes">
                {periodObjectives.map((o) => (
                  <option key={o.id} value={o.code}>
                    {o.topic}
                  </option>
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                {terms.levelLabel}
              </label>
              <input
                type="text"
                value={cLevel}
                onChange={(e) => setCLevel(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Nilai Batas</label>
              <input
                type="number"
                min={0}
                max={100}
                value={cThreshold}
                onChange={(e) => setCThreshold(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Deskripsi Kriteria
            </label>
            <textarea
              rows={2}
              required
              value={cText}
              onChange={(e) => setCText(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-rose-700 mb-1">
                Interval Belum Tuntas
              </label>
              <textarea
                rows={2}
                value={cBelow}
                onChange={(e) => setCBelow(e.target.value)}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-amber-700 mb-1">
                Interval Cukup
              </label>
              <textarea
                rows={2}
                value={cSuff}
                onChange={(e) => setCSuff(e.target.value)}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-teal-700 mb-1">Interval Baik</label>
              <textarea
                rows={2}
                value={cGood}
                onChange={(e) => setCGood(e.target.value)}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-emerald-700 mb-1">
                Interval Sangat Baik
              </label>
              <textarea
                rows={2}
                value={cExc}
                onChange={(e) => setCExc(e.target.value)}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setCritModal(false)}
              className="px-4 py-2 text-sm border border-slate-300 rounded-lg"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
            >
              Simpan
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={confirmState.open}
        onClose={() => setConfirmState((s) => ({ ...s, open: false }))}
        onConfirm={confirmState.onConfirm}
        title={confirmState.title}
        description={confirmState.description}
      />
    </div>
  );
}
