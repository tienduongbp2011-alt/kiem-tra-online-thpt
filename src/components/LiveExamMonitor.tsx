import React, { useState, useMemo, useEffect } from 'react';
import {
  Activity,
  Users,
  CheckCircle2,
  Clock,
  AlertCircle,
  Search,
  RefreshCw,
  Radio,
  FileSpreadsheet,
} from 'lucide-react';
import { Assignment, Student, Submission } from '../types';
import { exportToExcel } from '../utils/officeDocumentUtils';

interface LiveExamMonitorProps {
  assignments: Assignment[];
  students: Student[];
  submissions: Submission[];
  initialAssignmentId?: string;
  onRefreshProgress?: () => Promise<void> | void;
  isRefreshing?: boolean;
}

function extractClassCode(str: string): string {
  const m = String(str || '')
    .toUpperCase()
    .match(/\b(10|11|12)[A-Z]\d*\b/);
  return m ? m[0] : String(str || '').trim().toLowerCase();
}

function doesAssignmentMatchStudent(asg: Assignment, st: Student): boolean {
  if (asg.classId && st.classId && asg.classId === st.classId) return true;
  const asgCode = extractClassCode(asg.className || asg.classId);
  const stCode = extractClassCode(st.className || st.classId);
  return Boolean(asgCode && stCode && asgCode === stCode);
}

function formatTimeOnly(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(11, 19) || '—';
  return d.toLocaleTimeString('vi-VN', { hour12: false });
}

function countAnsweredQuestions(sub?: Submission): number {
  if (!sub || !sub.answersMap) return 0;
  return Object.values(sub.answersMap).filter((val) => String(val || '').trim() !== '').length;
}

type ProgressState = 'in_progress' | 'submitted' | 'not_started';

interface StudentProgressRow {
  student: Student;
  latestSubmission?: Submission;
  progressState: ProgressState;
  answeredCount: number;
  totalQuestions: number;
  progressPercent: number;
  elapsedMinutes: number;
  remainingMinutes: number;
}

export const LiveExamMonitor: React.FC<LiveExamMonitorProps> = ({
  assignments,
  students,
  submissions,
  initialAssignmentId,
  onRefreshProgress,
  isRefreshing = false,
}) => {
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string>(
    initialAssignmentId || assignments[0]?.id || ''
  );
  const [statusFilter, setStatusFilter] = useState<'ALL' | ProgressState>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [autoRefreshEnabled, setAutoRefreshEnabled] = useState<boolean>(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>(
    new Date().toLocaleTimeString('vi-VN', { hour12: false })
  );

  // Sync selected assignment when initialAssignmentId or assignments list changes
  useEffect(() => {
    if (initialAssignmentId && assignments.some((a) => a.id === initialAssignmentId)) {
      setSelectedAssignmentId(initialAssignmentId);
      return;
    }
    if (!selectedAssignmentId || !assignments.some((a) => a.id === selectedAssignmentId)) {
      setSelectedAssignmentId(assignments[0]?.id || '');
    }
  }, [initialAssignmentId, assignments, selectedAssignmentId]);

  // Light auto-polling every 8 seconds while teacher is monitoring live progress
  useEffect(() => {
    if (!autoRefreshEnabled || !onRefreshProgress || assignments.length === 0) return;
    const interval = setInterval(() => {
      void onRefreshProgress();
      setLastSyncedAt(new Date().toLocaleTimeString('vi-VN', { hour12: false }));
    }, 8000);
    return () => clearInterval(interval);
  }, [autoRefreshEnabled, onRefreshProgress, assignments.length]);

  const selectedAssignment = useMemo(
    () => assignments.find((a) => a.id === selectedAssignmentId) || assignments[0] || null,
    [assignments, selectedAssignmentId]
  );

  const validStudents = useMemo(() => {
    return students.filter((st) => {
      if (st.accountStatus === 'suspended') return false;
      const nameLow = String(st.fullName || '').trim().toLowerCase();
      const codeLow = String(st.studentCode || '').trim().toLowerCase();
      if (
        (nameLow === 'họ và tên' || nameLow === 'hovaten') &&
        (codeLow === 'mã học sinh' || codeLow === 'mahocsinh')
      ) {
        return false;
      }
      return Boolean(nameLow);
    });
  }, [students]);

  const progressRows: StudentProgressRow[] = useMemo(() => {
    if (!selectedAssignment) return [];

    const totalQuestions = (selectedAssignment.questionsSnapshot || []).length;
    const durationMin = Number(selectedAssignment.durationMinutes) || 45;

    // Submissions belonging to this assignment
    const asgSubmissions = submissions.filter((s) => s.assignmentId === selectedAssignment.id);

    // Build student map for assigned class + any student who already has a submission
    const studentMap = new Map<string, Student>();
    for (const st of validStudents) {
      if (doesAssignmentMatchStudent(selectedAssignment, st)) {
        studentMap.set(st.id, st);
      }
    }
    for (const sub of asgSubmissions) {
      if (!studentMap.has(sub.studentId)) {
        const matched = validStudents.find(
          (st) =>
            st.id === sub.studentId ||
            (st.studentCode &&
              sub.studentCode &&
              st.studentCode.toLowerCase() === sub.studentCode.toLowerCase())
        );
        if (matched) {
          studentMap.set(matched.id, matched);
        } else {
          studentMap.set(sub.studentId, {
            id: sub.studentId,
            studentCode: sub.studentCode || 'HS',
            fullName: sub.studentName || 'Học sinh',
            classId: sub.classId,
            className: sub.className || selectedAssignment.className,
            grade: sub.grade || selectedAssignment.grade,
            accountStatus: 'active',
            loginCode: sub.studentCode || '',
            avgScore: 0,
            completedExamsCount: 0,
            isDemo: false,
            ownerId: sub.ownerId || '',
            createdAt: sub.createdAt,
            updatedAt: sub.updatedAt,
          });
        }
      }
    }

    const nowMs = Date.now();
    const rows: StudentProgressRow[] = Array.from(studentMap.values()).map((st) => {
      const stSubs = asgSubmissions
        .filter(
          (s) =>
            s.studentId === st.id ||
            (st.studentCode &&
              s.studentCode &&
              s.studentCode.toLowerCase() === st.studentCode.toLowerCase())
        )
        .sort((a, b) => {
          const timeA = a.updatedAt || a.submittedAt || a.startedAt || a.createdAt || '';
          const timeB = b.updatedAt || b.submittedAt || b.startedAt || b.createdAt || '';
          const cmp = timeB.localeCompare(timeA);
          if (cmp !== 0) return cmp;
          const aDone = ['Đã nộp', 'Chờ chấm', 'Đã chấm'].includes(a.status) ? 1 : 0;
          const bDone = ['Đã nộp', 'Chờ chấm', 'Đã chấm'].includes(b.status) ? 1 : 0;
          if (aDone !== bDone) return bDone - aDone;
          return countAnsweredQuestions(b) - countAnsweredQuestions(a);
        });

      const latest = stSubs[0];
      let progressState: ProgressState = 'not_started';
      if (latest) {
        if (latest.status === 'Đang làm bài') {
          progressState = 'in_progress';
        } else if (['Đã nộp', 'Chờ chấm', 'Đã chấm'].includes(latest.status)) {
          progressState = 'submitted';
        }
      }

      const answeredCount = countAnsweredQuestions(latest);
      const progressPercent =
        totalQuestions > 0 ? Math.min(100, Math.round((answeredCount / totalQuestions) * 100)) : 0;

      let elapsedMinutes = 0;
      let remainingMinutes = durationMin;
      if (latest?.startedAt) {
        const startMs = new Date(latest.startedAt).getTime();
        if (!Number.isNaN(startMs)) {
          const endMs =
            progressState === 'submitted' && latest.submittedAt
              ? new Date(latest.submittedAt).getTime()
              : nowMs;
          elapsedMinutes = Math.max(0, Math.round((endMs - startMs) / 60000));
          remainingMinutes = Math.max(0, durationMin - elapsedMinutes);
        }
      }

      return {
        student: st,
        latestSubmission: latest,
        progressState,
        answeredCount,
        totalQuestions,
        progressPercent,
        elapsedMinutes,
        remainingMinutes,
      };
    });

    // Sort: In-progress first, then Submitted, then Not Started; alphabetically inside each group
    const rank: Record<ProgressState, number> = {
      in_progress: 0,
      submitted: 1,
      not_started: 2,
    };
    return rows.sort((a, b) => {
      if (rank[a.progressState] !== rank[b.progressState]) {
        return rank[a.progressState] - rank[b.progressState];
      }
      return a.student.fullName.localeCompare(b.student.fullName, 'vi');
    });
  }, [selectedAssignment, validStudents, submissions]);

  const counts = useMemo(() => {
    const total = progressRows.length;
    const inProgress = progressRows.filter((r) => r.progressState === 'in_progress').length;
    const submitted = progressRows.filter((r) => r.progressState === 'submitted').length;
    const notStarted = progressRows.filter((r) => r.progressState === 'not_started').length;
    return { total, inProgress, submitted, notStarted };
  }, [progressRows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return progressRows.filter((row) => {
      const matchStatus = statusFilter === 'ALL' || row.progressState === statusFilter;
      const matchSearch =
        !q ||
        row.student.fullName.toLowerCase().includes(q) ||
        row.student.studentCode.toLowerCase().includes(q);
      return matchStatus && matchSearch;
    });
  }, [progressRows, statusFilter, searchQuery]);

  const handleManualRefresh = async () => {
    if (onRefreshProgress) {
      await onRefreshProgress();
    }
    setLastSyncedAt(new Date().toLocaleTimeString('vi-VN', { hour12: false }));
  };

  const handleExportProgressExcel = () => {
    if (!selectedAssignment) return;
    exportToExcel(
      `Tien_Do_Thi_${selectedAssignment.className}_${selectedAssignment.examTitle}`.replace(
        /\s+/g,
        '_'
      ),
      'TienDoThiTrucTuyen',
      [
        'STT',
        'Mã học sinh',
        'Họ và tên',
        'Lớp',
        'Trạng thái',
        'Số câu đã làm',
        'Tổng số câu',
        'Tỉ lệ (%)',
        'Giờ bắt đầu',
        'Giờ nộp bài',
        'Điểm số',
      ],
      filteredRows.map((r, idx) => [
        idx + 1,
        r.student.studentCode,
        r.student.fullName,
        r.student.className,
        r.progressState === 'in_progress'
          ? 'Đang làm bài'
          : r.progressState === 'submitted'
          ? r.latestSubmission?.status || 'Đã nộp'
          : 'Chưa vào thi',
        r.answeredCount,
        r.totalQuestions,
        `${r.progressPercent}%`,
        formatTimeOnly(r.latestSubmission?.startedAt),
        formatTimeOnly(r.latestSubmission?.submittedAt),
        r.progressState === 'submitted' ? r.latestSubmission?.totalScore ?? 0 : '',
      ])
    );
  };

  if (assignments.length === 0) {
    return (
      <div className="bg-white rounded-xl p-8 sm:p-12 text-center border border-slate-200 space-y-3">
        <Activity className="w-10 h-10 text-[#168BFA] mx-auto" />
        <h3 className="text-base sm:text-lg font-bold text-[#0D47A1]">
          Chưa có đề kiểm tra nào được giao cho lớp
        </h3>
        <p className="text-xs sm:text-sm text-slate-600 max-w-lg mx-auto">
          Để theo dõi tiến độ học sinh vào thi, giáo viên vui lòng vào phân hệ{' '}
          <strong>4. Đề kiểm tra</strong> và nhấn nút <strong>&quot;Giao bài cho lớp&quot;</strong>{' '}
          trên đề thi muốn tổ chức kiểm tra trực tuyến.
        </p>
      </div>
    );
  }

  const submittedPct =
    counts.total > 0 ? Math.round((counts.submitted / counts.total) * 100) : 0;
  const inProgressPct =
    counts.total > 0 ? Math.round((counts.inProgress / counts.total) * 100) : 0;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Control Bar: Assignment Selector & Auto-refresh */}
      <div className="bg-white rounded-xl p-4 sm:p-5 border border-slate-200 space-y-4 shadow-2xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex-1 min-w-0">
            <label className="block text-xs font-bold text-[#0D47A1] uppercase tracking-wider mb-1.5">
              Chọn lượt giao bài kiểm tra trực tuyến đang theo dõi:
            </label>
            <select
              value={selectedAssignment?.id || ''}
              onChange={(e) => {
                setSelectedAssignmentId(e.target.value);
                setStatusFilter('ALL');
              }}
              className="w-full px-3.5 py-2.5 bg-[#F4F8FC] border-2 border-[#168BFA] rounded-xl text-sm font-bold text-[#0D47A1] focus:outline-none"
            >
              {assignments.map((asg) => (
                <option key={asg.id} value={asg.id}>
                  [{asg.className}] {asg.examTitle} — {asg.durationMinutes} phút (
                  {(asg.questionsSnapshot || []).length} câu)
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 pt-1 lg:pt-5">
            <button
              type="button"
              onClick={() => setAutoRefreshEnabled((v) => !v)}
              className={`px-3 py-2 rounded-xl text-xs font-bold border flex items-center gap-1.5 cursor-pointer transition-colors ${
                autoRefreshEnabled
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                  : 'bg-slate-100 border-slate-300 text-slate-600'
              }`}
              title="Tự động cập nhật tiến độ mỗi 8 giây"
            >
              <Radio className={`w-3.5 h-3.5 ${autoRefreshEnabled ? 'animate-pulse text-emerald-600' : ''}`} />
              <span>{autoRefreshEnabled ? 'Tự động cập nhật (8s)' : 'Tạm dừng tự động'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleManualRefresh()}
              disabled={isRefreshing}
              className="px-3.5 py-2 rounded-xl bg-[#0D47A1] hover:bg-[#168BFA] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>Làm mới ngay</span>
            </button>

            <button
              type="button"
              onClick={handleExportProgressExcel}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Xuất Excel</span>
            </button>
          </div>
        </div>

        {selectedAssignment && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs text-slate-600">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>
                Lớp được giao: <strong className="text-[#0D47A1]">{selectedAssignment.className}</strong>
              </span>
              <span>
                Thời lượng: <strong>{selectedAssignment.durationMinutes} phút</strong>
              </span>
              <span>
                Số câu hỏi: <strong>{(selectedAssignment.questionsSnapshot || []).length} câu</strong>
              </span>
              <span>
                Hạn nộp: <strong className="tabular-nums">{selectedAssignment.dueTime.replace('T', ' ')}</strong>
              </span>
            </div>
            <span className="text-[11px] text-slate-500 tabular-nums">
              Cập nhật lúc: <strong>{lastSyncedAt}</strong>
            </span>
          </div>
        )}
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => setStatusFilter('ALL')}
          className={`text-left p-4 rounded-xl border-2 transition-all cursor-pointer bg-white ${
            statusFilter === 'ALL' ? 'border-[#0D47A1] shadow-xs' : 'border-slate-200 hover:border-blue-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>Tổng sĩ số lớp</span>
            <Users className="w-4 h-4 text-[#0D47A1]" />
          </div>
          <p className="text-2xl font-bold text-[#0D47A1] mt-1 tabular-nums">{counts.total} HS</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Danh sách lớp được giao đề</p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('in_progress')}
          className={`text-left p-4 rounded-xl border-2 transition-all cursor-pointer bg-white ${
            statusFilter === 'in_progress'
              ? 'border-[#168BFA] ring-2 ring-[#168BFA]/20 shadow-xs'
              : 'border-blue-200 hover:border-[#168BFA]'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-bold text-[#168BFA]">
            <span>Đang vào làm bài</span>
            <Activity className="w-4 h-4 text-[#168BFA]" />
          </div>
          <p className="text-2xl font-bold text-[#168BFA] mt-1 tabular-nums">
            {counts.inProgress} HS
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Đang mở đề &amp; trả lời câu hỏi</p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('submitted')}
          className={`text-left p-4 rounded-xl border-2 transition-all cursor-pointer bg-white ${
            statusFilter === 'submitted'
              ? 'border-emerald-600 ring-2 ring-emerald-500/20 shadow-xs'
              : 'border-emerald-200 hover:border-emerald-400'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-bold text-emerald-700">
            <span>Đã nộp bài</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
            {counts.submitted} HS
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Hoàn thành ({submittedPct}% sĩ số)</p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('not_started')}
          className={`text-left p-4 rounded-xl border-2 transition-all cursor-pointer bg-white ${
            statusFilter === 'not_started'
              ? 'border-amber-500 ring-2 ring-amber-400/20 shadow-xs'
              : 'border-amber-200 hover:border-amber-400'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-bold text-amber-700">
            <span>Chưa vào thi</span>
            <AlertCircle className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">
            {counts.notStarted} HS
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Chưa bắt đầu làm bài</p>
        </button>
      </div>

      {/* Overall Stacked Progress Bar */}
      <div className="bg-white rounded-xl p-4 border border-slate-200 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
          <span className="text-[#0D47A1]">Tiến độ phòng thi trực tuyến toàn lớp:</span>
          <div className="flex flex-wrap items-center gap-3 text-[11px]">
            <span className="text-emerald-700">● Đã nộp: {counts.submitted}</span>
            <span className="text-[#168BFA]">● Đang làm: {counts.inProgress}</span>
            <span className="text-amber-700">● Chưa vào: {counts.notStarted}</span>
          </div>
        </div>
        <div className="w-full h-3.5 bg-slate-100 rounded-full overflow-hidden flex">
          {submittedPct > 0 && (
            <div
              className="bg-emerald-500 h-full transition-all duration-300"
              style={{ width: `${submittedPct}%` }}
              title={`Đã nộp: ${counts.submitted} HS`}
            />
          )}
          {inProgressPct > 0 && (
            <div
              className="bg-[#168BFA] h-full transition-all duration-300"
              style={{ width: `${inProgressPct}%` }}
              title={`Đang làm bài: ${counts.inProgress} HS`}
            />
          )}
        </div>
      </div>

      {/* Filter & Student Progress Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tên hoặc mã học sinh..."
              className="w-full pl-9 pr-3 py-2 bg-[#F4F8FC] border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-[#168BFA]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
            {(
              [
                { id: 'ALL', label: `Tất cả (${counts.total})` },
                { id: 'in_progress', label: `Đang thi (${counts.inProgress})` },
                { id: 'submitted', label: `Đã nộp (${counts.submitted})` },
                { id: 'not_started', label: `Chưa vào (${counts.notStarted})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg cursor-pointer transition-colors ${
                  statusFilter === tab.id
                    ? 'bg-[#0D47A1] text-white'
                    : 'bg-[#F4F8FC] text-slate-600 hover:bg-blue-50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-[#0D47A1] text-white text-xs">
              <tr>
                <th className="p-3 w-12 text-center">STT</th>
                <th className="p-3">Học sinh</th>
                <th className="p-3">Trạng thái thi</th>
                <th className="p-3 min-w-[180px]">Tiến độ trả lời câu hỏi</th>
                <th className="p-3">Thời gian vào / nộp</th>
                <th className="p-3 text-right">Điểm số</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-slate-500 text-sm">
                    Không có học sinh nào phù hợp với bộ lọc hiện tại.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row, idx) => (
                  <tr
                    key={row.student.id}
                    className={`transition-colors ${
                      row.progressState === 'in_progress'
                        ? 'bg-blue-50/40 hover:bg-blue-50/80'
                        : 'hover:bg-[#F4F8FC]'
                    }`}
                  >
                    <td className="p-3 text-center text-slate-500 tabular-nums font-semibold">
                      {idx + 1}
                    </td>
                    <td className="p-3">
                      <p className="font-bold text-[#0D47A1]">{row.student.fullName}</p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {row.student.studentCode} · {row.student.className}
                      </p>
                    </td>
                    <td className="p-3">
                      {row.progressState === 'in_progress' ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-100 text-[#0D47A1] text-xs font-bold">
                          <span className="w-2 h-2 rounded-full bg-[#168BFA] animate-ping" />
                          <span>Đang làm bài</span>
                        </span>
                      ) : row.progressState === 'submitted' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{row.latestSubmission?.status || 'Đã nộp'}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold">
                          <Clock className="w-3.5 h-3.5" />
                          <span>Chưa vào thi</span>
                        </span>
                      )}
                    </td>
                    <td className="p-3">
                      {row.progressState === 'not_started' ? (
                        <span className="text-xs text-slate-400">0 / {row.totalQuestions} câu</span>
                      ) : (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-xs font-bold tabular-nums">
                            <span className="text-[#17365D]">
                              {row.answeredCount} / {row.totalQuestions} câu
                            </span>
                            <span
                              className={
                                row.progressState === 'submitted'
                                  ? 'text-emerald-700'
                                  : 'text-[#168BFA]'
                              }
                            >
                              {row.progressPercent}%
                            </span>
                          </div>
                          <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                row.progressState === 'submitted'
                                  ? 'bg-emerald-500'
                                  : 'bg-[#168BFA]'
                              }`}
                              style={{ width: `${row.progressPercent}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </td>
                    <td className="p-3 text-xs text-slate-600 tabular-nums">
                      {row.progressState === 'not_started' ? (
                        <span className="text-slate-400">—</span>
                      ) : row.progressState === 'in_progress' ? (
                        <div>
                          <p>
                            Vào thi: <strong>{formatTimeOnly(row.latestSubmission?.startedAt)}</strong>
                          </p>
                          <p className="text-[11px] text-[#168BFA] font-semibold">
                            Đã làm {row.elapsedMinutes}p · Còn ~{row.remainingMinutes}p
                          </p>
                        </div>
                      ) : (
                        <div>
                          <p>
                            Nộp: <strong>{formatTimeOnly(row.latestSubmission?.submittedAt)}</strong>
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Vào: {formatTimeOnly(row.latestSubmission?.startedAt)} ({row.elapsedMinutes}p)
                          </p>
                        </div>
                      )}
                    </td>
                    <td className="p-3 text-right tabular-nums">
                      {row.progressState === 'submitted' ? (
                        <div>
                          <span className="font-bold text-[#FF8A00] text-sm sm:text-base">
                            {row.latestSubmission?.totalScore ?? 0} đ
                          </span>
                          <p className="text-[10px] text-slate-500">
                            Lần {row.latestSubmission?.attemptNumber || 1}/{selectedAssignment?.maxAttempts || 1}
                          </p>
                        </div>
                      ) : row.progressState === 'in_progress' ? (
                        <span className="text-xs font-semibold text-[#168BFA]">
                          Lần {row.latestSubmission?.attemptNumber || 1}/{selectedAssignment?.maxAttempts || 1}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
