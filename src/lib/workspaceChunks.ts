import { TeacherWorkspaceData } from '../types';

export interface WorkspaceChunkUpsert {
  key: string;
  dataJson: string;
}

export interface WorkspaceChunkDiff {
  upserts: WorkspaceChunkUpsert[];
  deletes: string[];
}

function safeId(raw: string | undefined | null, fallback = '_none'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_');
  return (cleaned || fallback).slice(0, 80);
}

function groupBy<T>(items: T[], getKey: (item: T) => string): Record<string, T[]> {
  const map: Record<string, T[]> = {};
  for (const item of items) {
    const k = getKey(item);
    if (!map[k]) map[k] = [];
    map[k].push(item);
  }
  return map;
}

/**
 * Memecah TeacherWorkspaceData menjadi potongan-potongan ringkas (chunk) per:
 * - core (periods, classrooms, schedules, events, weightsByPeriod, assessmentColumns)
 * - students:<classroomId>
 * - objectives:<periodId>, promes:<periodId>, plans:<periodId>, criteria:<periodId>
 * - journals:<periodId>, notes:<periodId>, remedial:<periodId>, analyses:<periodId>
 * - attendance:<periodId>:<classroomId> (tanpa mengulang periodId/classroomId di tiap record)
 * - scores:<columnId> (tanpa prefix `${columnId}::` & tanpa nilai null)
 */
export function workspaceToChunks(workspace: TeacherWorkspaceData): Record<string, string> {
  const chunks: Record<string, string> = {};

  chunks.core = JSON.stringify({
    periods: workspace.periods || [],
    classrooms: workspace.classrooms || [],
    schedules: workspace.schedules || [],
    events: workspace.events || [],
    weightsByPeriod: workspace.weightsByPeriod || {},
    assessmentColumns: workspace.assessmentColumns || [],
  });

  const byStudentClass = groupBy(workspace.students || [], (s) => safeId(s.classroomId));
  for (const [cid, list] of Object.entries(byStudentClass)) {
    chunks[`students:${cid}`] = JSON.stringify(list);
  }

  const byObjPeriod = groupBy(workspace.objectives || [], (o) => safeId(o.periodId));
  for (const [pid, list] of Object.entries(byObjPeriod)) {
    chunks[`objectives:${pid}`] = JSON.stringify(list);
  }

  const byPromesPeriod = groupBy(workspace.promes || [], (p) => safeId(p.periodId));
  for (const [pid, list] of Object.entries(byPromesPeriod)) {
    chunks[`promes:${pid}`] = JSON.stringify(list);
  }

  const byPlanPeriod = groupBy(workspace.lessonPlans || [], (lp) => safeId(lp.periodId));
  for (const [pid, list] of Object.entries(byPlanPeriod)) {
    chunks[`plans:${pid}`] = JSON.stringify(list);
  }

  const byCritPeriod = groupBy(workspace.masteryCriteria || [], (m) => safeId(m.periodId));
  for (const [pid, list] of Object.entries(byCritPeriod)) {
    chunks[`criteria:${pid}`] = JSON.stringify(list);
  }

  const byJournalPeriod = groupBy(workspace.journals || [], (j) => safeId(j.periodId));
  for (const [pid, list] of Object.entries(byJournalPeriod)) {
    chunks[`journals:${pid}`] = JSON.stringify(list);
  }

  const byNotePeriod = groupBy(workspace.studentNotes || [], (n) => safeId(n.periodId));
  for (const [pid, list] of Object.entries(byNotePeriod)) {
    chunks[`notes:${pid}`] = JSON.stringify(list);
  }

  const byRemPeriod = groupBy(workspace.remedialLogs || [], (r) => safeId(r.periodId));
  for (const [pid, list] of Object.entries(byRemPeriod)) {
    chunks[`remedial:${pid}`] = JSON.stringify(list);
  }

  const byAnalysisPeriod = groupBy(workspace.itemAnalyses || [], (a) => safeId(a.periodId));
  for (const [pid, list] of Object.entries(byAnalysisPeriod)) {
    chunks[`analyses:${pid}`] = JSON.stringify(list);
  }

  const byAttBucket = groupBy(
    workspace.attendance || [],
    (att) => `${safeId(att.periodId)}:${safeId(att.classroomId)}`
  );
  for (const [bucketSuffix, list] of Object.entries(byAttBucket)) {
    const compact = list.map((rec) => ({
      id: rec.id,
      date: rec.date,
      entries: rec.entries || {},
      notes: rec.notes || {},
    }));
    chunks[`attendance:${bucketSuffix}`] = JSON.stringify(compact);
  }

  const scoresByCol: Record<string, Record<string, number>> = {};
  for (const [fullKey, val] of Object.entries(workspace.gradeScores || {})) {
    if (val === null || val === undefined) continue;
    const sep = fullKey.indexOf('::');
    if (sep <= 0) continue;
    const colId = safeId(fullKey.slice(0, sep));
    const stuId = fullKey.slice(sep + 2);
    if (!stuId) continue;
    if (!scoresByCol[colId]) scoresByCol[colId] = {};
    scoresByCol[colId][stuId] = val;
  }
  for (const [colId, map] of Object.entries(scoresByCol)) {
    const sorted: Record<string, number> = {};
    for (const stuId of Object.keys(map).sort()) {
      sorted[stuId] = map[stuId];
    }
    chunks[`scores:${colId}`] = JSON.stringify(sorted);
  }

  return chunks;
}

export function diffWorkspaceChunks(
  prevChunks: Record<string, string>,
  nextChunks: Record<string, string>
): WorkspaceChunkDiff {
  const upserts: WorkspaceChunkUpsert[] = [];
  const deletes: string[] = [];

  for (const [key, dataJson] of Object.entries(nextChunks)) {
    if (prevChunks[key] !== dataJson) {
      upserts.push({ key, dataJson });
    }
  }
  for (const key of Object.keys(prevChunks)) {
    if (!(key in nextChunks)) {
      deletes.push(key);
    }
  }

  return { upserts, deletes };
}

export function splitDiffIntoBatches(
  diff: WorkspaceChunkDiff,
  maxOpsPerBatch = 25
): WorkspaceChunkDiff[] {
  const batches: WorkspaceChunkDiff[] = [];
  let current: WorkspaceChunkDiff = { upserts: [], deletes: [] };

  const pushIfFull = () => {
    if (current.upserts.length + current.deletes.length >= maxOpsPerBatch) {
      batches.push(current);
      current = { upserts: [], deletes: [] };
    }
  };

  for (const u of diff.upserts) {
    current.upserts.push(u);
    pushIfFull();
  }
  for (const d of diff.deletes) {
    current.deletes.push(d);
    pushIfFull();
  }
  if (current.upserts.length > 0 || current.deletes.length > 0) {
    batches.push(current);
  }

  return batches;
}
