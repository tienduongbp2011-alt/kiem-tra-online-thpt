import { Assignment, Exam, Submission } from '../types';

/**
 * Chuẩn hóa khóa định danh lớp học để nhận diện cùng một lớp ngay cả khi ID lớp thay đổi (nhập lại Excel)
 * hoặc tên lớp viết khác nhau ("10A3" vs "Lớp 10A3").
 */
export function normalizeAssignClassKey(classId?: string, className?: string): string {
  const rawName = String(className || '')
    .trim()
    .toLowerCase()
    .replace(/^lớp\s+/i, '')
    .replace(/\s+/g, '');
  if (rawName) return `name:${rawName}`;
  const rawId = String(classId || '').trim().toLowerCase();
  if (rawId) {
    const strippedId = rawId.replace(/^class_/, '');
    if (/^(10|11|12)[a-z]\d*$/i.test(strippedId)) {
      return `name:${strippedId}`;
    }
    return `id:${rawId}`;
  }
  return 'unknown';
}

export function resolveCanonicalExamId(asg: Assignment, examsList: Exam[]): string | null {
  if (examsList.some((e) => e.id === asg.examId)) {
    return asg.examId;
  }
  const titleLower = (asg.examTitle || '').trim().toLowerCase();
  if (!titleLower) return null;
  const byTitle = examsList.find((e) => (e.title || '').trim().toLowerCase() === titleLower);
  return byTitle ? byTitle.id : null;
}

export function isAssignmentForExamAndClass(
  asg: Assignment,
  examId: string,
  examTitle: string | undefined,
  classId: string,
  className: string
): boolean {
  const sameExam =
    asg.examId === examId ||
    Boolean(
      examTitle &&
        asg.examTitle &&
        asg.examTitle.trim().toLowerCase() === examTitle.trim().toLowerCase()
    );
  if (!sameExam) return false;
  return normalizeAssignClassKey(asg.classId, asg.className) === normalizeAssignClassKey(classId, className);
}

export interface ConsolidationResult {
  consolidatedAssignments: Assignment[];
  orphanedAssignments: Assignment[];
  redundantAssignments: Assignment[];
  updatedSubmissions: Submission[];
  submissionsToMigrate: Submission[];
  migratedDraftMapping: Array<{ fromAssignmentId: string; toAssignmentId: string }>;
}

/**
 * Lọc bỏ bài giao của đề đã xóa và hợp nhất các bài giao trùng lặp theo cặp (Đề thi, Lớp học)
 * thành duy nhất 1 lượt giao chuẩn, đồng thời chuyển toàn bộ bài làm của học sinh sang bản giữ lại.
 */
export function consolidateAssignments(
  assignmentsList: Assignment[],
  submissionsList: Submission[],
  examsList: Exam[]
): ConsolidationResult {
  const orphanedAssignments: Assignment[] = [];
  const validGroups = new Map<string, Assignment[]>();

  for (const asg of assignmentsList) {
    const canonicalExamId = resolveCanonicalExamId(asg, examsList);
    if (!canonicalExamId) {
      orphanedAssignments.push(asg);
      continue;
    }
    const classKey = normalizeAssignClassKey(asg.classId, asg.className);
    const groupKey = `${canonicalExamId}::${classKey}`;
    const existingGroup = validGroups.get(groupKey) || [];
    existingGroup.push(asg);
    validGroups.set(groupKey, existingGroup);
  }

  const consolidatedAssignments: Assignment[] = [];
  const redundantAssignments: Assignment[] = [];
  const duplicateToPrimaryId = new Map<string, string>();
  const migratedDraftMapping: Array<{ fromAssignmentId: string; toAssignmentId: string }> = [];

  for (const group of validGroups.values()) {
    if (group.length === 1) {
      consolidatedAssignments.push(group[0]);
      continue;
    }

    // Ưu tiên giữ lại bản mới nhất (lần chỉnh sửa/giao lại sau cùng)
    const sorted = [...group].sort((a, b) => {
      const tA = (a.updatedAt || a.createdAt || '').localeCompare(b.updatedAt || b.createdAt || '');
      return -tA;
    });

    const primary = sorted[0];
    consolidatedAssignments.push(primary);

    for (let i = 1; i < sorted.length; i++) {
      const dup = sorted[i];
      redundantAssignments.push(dup);
      duplicateToPrimaryId.set(dup.id, primary.id);
      migratedDraftMapping.push({ fromAssignmentId: dup.id, toAssignmentId: primary.id });
    }
  }

  // Sắp xếp lại danh sách giao bài theo mới nhất trước
  consolidatedAssignments.sort((a, b) =>
    (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '')
  );

  // Chuyển toàn bộ bài làm thuộc các bản giao trùng lặp sang ID của bản giao chính
  const submissionsToMigrate: Submission[] = [];
  const updatedSubmissions = submissionsList.map((sub) => {
    const targetPrimaryId = duplicateToPrimaryId.get(sub.assignmentId);
    if (!targetPrimaryId) return sub;
    const migrated: Submission = {
      ...sub,
      assignmentId: targetPrimaryId,
    };
    submissionsToMigrate.push(migrated);
    return migrated;
  });

  return {
    consolidatedAssignments,
    orphanedAssignments,
    redundantAssignments,
    updatedSubmissions,
    submissionsToMigrate,
    migratedDraftMapping,
  };
}
