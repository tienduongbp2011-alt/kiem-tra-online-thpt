import React, { useState, useMemo } from 'react';
import {
  GraduationCap,
  ShieldCheck,
  KeyRound,
  UserCheck,
  LogIn,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Search,
  BookOpen,
  PlayCircle,
  School,
  RefreshCw,
} from 'lucide-react';
import { ClassRoom, Student } from '../types';
import { SchoolBookTechLogo, TeacherAvatarSvg } from './BrandIllustrations';
import { PWAInstallButton } from './PWAInstallButton';

interface LoginPortalGateProps {
  classes: ClassRoom[];
  students: Student[];
  isLoadingStudents?: boolean;
  onRefreshStudents?: () => Promise<void> | void;
  onStudentLoginSuccess: (student: Student) => void;
  onTeacherLoginSuccess: () => void;
}

function normalizeClassKey(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^lớp\s+/i, '')
    .replace(/\s*-\s*tin\s*học.*$/i, '')
    .trim();
}

export const LoginPortalGate: React.FC<LoginPortalGateProps> = ({
  classes,
  students,
  isLoadingStudents = false,
  onRefreshStudents,
  onStudentLoginSuccess,
  onTeacherLoginSuccess,
}) => {
  // Detect if opened via Student App link (?mode=student) or installed as standalone mobile PWA
  const [studentOnlyAppMode, setStudentOnlyAppMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    return params.get('mode') === 'student' || isStandalone;
  });

  // Mobile active tab: default to 'student' so students on phones immediately see their login form
  const [mobileActiveWindow, setMobileActiveWindow] = useState<'student' | 'teacher'>('student');

  // Student Login Window State
  const [selectedClassFilter, setSelectedClassFilter] = useState<string>('ALL');
  const [studentSearchText, setStudentSearchText] = useState<string>('');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [studentLoginCode, setStudentLoginCode] = useState<string>('');
  const [showStudentPass, setShowStudentPass] = useState<boolean>(false);
  const [studentError, setStudentError] = useState<string>('');

  // Teacher Login Window State
  const [teacherUsername, setTeacherUsername] = useState<string>('tienduongbp2011@gmail.com');
  const [teacherPassword, setTeacherPassword] = useState<string>('');
  const [showTeacherPass, setShowTeacherPass] = useState<boolean>(false);
  const [teacherError, setTeacherError] = useState<string>('');

  // Exclude accidental Excel header-row imports and suspended accounts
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

  // Extract distinct class options from active students (plus teacher-owned classes)
  const classOptions = useMemo(() => {
    const map = new Map<string, { label: string; count: number }>();

    for (const s of validStudents) {
      const clsName = String(s.className || '').trim();
      const key = normalizeClassKey(clsName);
      if (!key) continue;
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        const displayLabel = /^lớp\s+/i.test(clsName) ? clsName : `Lớp ${clsName}`;
        map.set(key, { label: displayLabel, count: 1 });
      }
    }

    for (const c of classes) {
      const code = String(c.code || c.name || '').trim();
      const key = normalizeClassKey(code);
      if (!key) continue;
      // Skip unrelated empty classes from shared DB tables
      if (!map.has(key) && c.ownerId !== 'teacher_nguyen_tien_duong') {
        continue;
      }
      if (!map.has(key)) {
        const rawLabel = c.name || `Lớp ${code}`;
        map.set(key, {
          label: /^lớp\s+/i.test(rawLabel) ? rawLabel : `Lớp ${rawLabel}`,
          count: 0,
        });
      }
    }

    return Array.from(map.entries())
      .map(([key, info]) => ({ key, label: info.label, count: info.count }))
      .sort((a, b) => a.label.localeCompare(b.label, 'vi'));
  }, [classes, validStudents]);

  // Filter students by selected class and search text
  const filteredStudents = useMemo(() => {
    return validStudents.filter((st) => {
      if (selectedClassFilter !== 'ALL') {
        const stKey = normalizeClassKey(st.className || '');
        const stCls = String(st.className || '').toLowerCase();
        const stClsId = String(st.classId || '').toLowerCase();
        if (
          stKey !== selectedClassFilter &&
          !stCls.includes(selectedClassFilter) &&
          !stClsId.includes(selectedClassFilter)
        ) {
          return false;
        }
      }

      if (studentSearchText.trim()) {
        const q = studentSearchText.trim().toLowerCase();
        const matchName = String(st.fullName || '').toLowerCase().includes(q);
        const matchCode = String(st.studentCode || '').toLowerCase().includes(q);
        const matchClass = String(st.className || '').toLowerCase().includes(q);
        return matchName || matchCode || matchClass;
      }

      return true;
    });
  }, [validStudents, selectedClassFilter, studentSearchText]);

  const selectedStudent = useMemo(() => {
    return validStudents.find((s) => s.id === selectedStudentId) || null;
  }, [validStudents, selectedStudentId]);

  const handleStudentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setStudentError('');

    if (!selectedStudent) {
      setStudentError('Vui lòng chọn đúng họ và tên học sinh trong danh sách trước khi đăng nhập.');
      return;
    }

    const inputCode = studentLoginCode.trim().toLowerCase();
    if (!inputCode) {
      setStudentError('Vui lòng nhập Mã đăng nhập của học sinh.');
      return;
    }

    const expectedLoginCode = String(selectedStudent.loginCode || '').trim().toLowerCase();
    const expectedStudentCode = String(selectedStudent.studentCode || '').trim().toLowerCase();

    if (inputCode === expectedLoginCode || inputCode === expectedStudentCode) {
      onStudentLoginSuccess(selectedStudent);
    } else {
      setStudentError(
        `Mã đăng nhập không chính xác cho học sinh "${selectedStudent.fullName}". Vui lòng kiểm tra lại.`
      );
    }
  };

  const handleTeacherSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTeacherError('');

    const userClean = teacherUsername.trim().toLowerCase();
    const passClean = teacherPassword.trim();

    if (!userClean) {
      setTeacherError('Vui lòng nhập Email hoặc Tên đăng nhập Giáo viên.');
      return;
    }

    if (!passClean) {
      setTeacherError('Vui lòng nhập Mật khẩu quản trị của Giáo viên.');
      return;
    }

    const savedCustomPass = localStorage.getItem('thpt_thanh_hoa_teacher_pass') || '';
    const validPasswords = ['123456', 'thanhhoa2026', 'admin123', savedCustomPass].filter(Boolean);
    const validUsers = [
      'tienduongbp2011@gmail.com',
      'giaovien',
      'admin',
      'nguyentienduong',
      'gv',
    ];

    if (
      validUsers.includes(userClean) &&
      validPasswords.some((p) => p.toLowerCase() === passClean.toLowerCase())
    ) {
      onTeacherLoginSuccess();
    } else {
      setTeacherError('Tài khoản hoặc mật khẩu Giáo viên chưa chính xác. Vui lòng kiểm tra lại.');
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F8FC] text-[#17365D] flex flex-col justify-between">
      {/* Top School Banner - Compact on mobile, full on desktop */}
      <header className="bg-[#0D47A1] text-white border-b-4 border-[#FF8A00] shadow-md">
        <div className="max-w-7xl mx-auto px-3.5 sm:px-6 py-3 sm:py-4 flex flex-col md:flex-row items-center justify-between gap-2.5 sm:gap-4">
          <div className="flex items-center gap-3 w-full md:w-auto">
            <div className="bg-white p-1.5 rounded-xl shadow-xs shrink-0">
              <SchoolBookTechLogo className="w-10 h-10 sm:w-12 sm:h-12" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="px-2 py-0.5 rounded bg-[#FF8A00] text-white text-[10px] sm:text-xs font-bold uppercase tracking-wider">
                  Cổng Đăng Nhập
                </span>
                <span className="text-[11px] sm:text-xs text-blue-100 font-semibold truncate">
                  Trường THPT Thanh Hòa · Đồng Nai
                </span>
              </div>
              <h1 className="text-base sm:text-xl md:text-2xl font-bold tracking-tight text-white mt-0.5 leading-snug">
                TIN HỌC THPT THANH HÒA
              </h1>
              <p className="text-[11px] sm:text-xs text-blue-100">
                GV: <strong className="text-[#00C8FF]">Nguyễn Tiến Dương</strong> · Môn:{' '}
                <strong>Tin học THPT</strong>
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between md:justify-end gap-2.5 w-full md:w-auto">
            <PWAInstallButton variant="header" />
            <div className="hidden md:flex items-center gap-2.5 bg-[#082F6E] px-4 py-2.5 rounded-xl border border-blue-700 text-xs shrink-0">
              <School className="w-4 h-4 text-[#00C8FF]" />
              <div>
                <p className="font-bold text-white">Hệ thống Kiểm tra Trực tuyến</p>
                <p className="text-blue-200 text-[11px]">
                  {validStudents.length} học sinh · {classOptions.length} lớp học
                </p>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-8 flex flex-col justify-start lg:justify-center">
        <div className="mb-4">
          <PWAInstallButton variant="banner" />
        </div>

        {/* Mobile Window Switcher Tabs (Hidden when in dedicated Student App Mode) */}
        {!studentOnlyAppMode && (
          <div className="lg:hidden mb-4">
            <div className="grid grid-cols-2 gap-2 bg-white p-1.5 rounded-2xl border-2 border-slate-200 shadow-xs">
              <button
                type="button"
                onClick={() => setMobileActiveWindow('student')}
                className={`py-3 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  mobileActiveWindow === 'student'
                    ? 'bg-[#0D47A1] text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <GraduationCap className="w-4 h-4 shrink-0" />
                <span>Học sinh làm bài</span>
              </button>
              <button
                type="button"
                onClick={() => setMobileActiveWindow('teacher')}
                className={`py-3 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  mobileActiveWindow === 'teacher'
                    ? 'bg-[#0D47A1] text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Giáo viên quản trị</span>
              </button>
            </div>
          </div>
        )}

        {!studentOnlyAppMode && (
          <div className="hidden lg:block text-center max-w-3xl mx-auto mb-6 space-y-1">
            <h2 className="text-xl sm:text-2xl font-bold text-[#0D47A1] uppercase">
              Cổng Đăng Nhập Kiểm Tra Trực Tuyến & Quản Trị Dạy Học
            </h2>
            <p className="text-sm text-slate-600">
              Học sinh chọn đúng tên trong danh sách và nhập mã đăng nhập ở{' '}
              <strong className="text-[#0D47A1]">Cửa sổ Học sinh</strong> để vào làm bài thi.
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* ===============================================================
              WINDOW 1: STUDENT ONLINE EXAM LOGIN WINDOW
          =============================================================== */}
          <div
            className={`${
              studentOnlyAppMode
                ? 'flex lg:col-span-8 lg:col-start-3'
                : mobileActiveWindow === 'student'
                ? 'flex lg:col-span-7'
                : 'hidden lg:flex lg:col-span-7'
            } bg-white rounded-2xl border-2 border-[#168BFA] shadow-md overflow-hidden flex-col justify-between`}
          >
            <div>
              {/* Window Title Bar */}
              <div className="bg-gradient-to-r from-[#0D47A1] to-[#168BFA] text-white px-4 sm:px-6 py-3.5 sm:py-4 flex items-center justify-between">
                <div className="flex items-center gap-2.5 sm:gap-3">
                  <div className="p-2 sm:p-2.5 rounded-xl bg-white/15 shrink-0">
                    <GraduationCap className="w-5 h-5 sm:w-6 sm:h-6 text-[#00C8FF]" />
                  </div>
                  <div>
                    <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[#00C8FF] block">
                      Cửa sổ đăng nhập Học sinh
                    </span>
                    <h3 className="text-base sm:text-lg font-bold text-white leading-tight">
                      KIỂM TRA TRỰC TUYẾN CHO HỌC SINH
                    </h3>
                  </div>
                </div>
                <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/15 text-xs font-bold">
                  <PlayCircle className="w-3.5 h-3.5 text-[#00C8FF]" />
                  <span>Phòng thi</span>
                </span>
              </div>

              {/* Student Login Form Body */}
              <form onSubmit={handleStudentSubmit} className="p-4 sm:p-6 space-y-4">
                {studentError && (
                  <div className="p-3.5 rounded-xl bg-red-50 border border-red-300 text-red-900 text-xs sm:text-sm font-bold flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <span>{studentError}</span>
                  </div>
                )}

                {/* Filter by Class & Search Name */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#F4F8FC] p-3 sm:p-3.5 rounded-xl border border-slate-200">
                  <div>
                    <label className="block text-xs font-bold text-[#0D47A1] mb-1">
                      Chọn Lớp học của em:
                    </label>
                    <select
                      value={selectedClassFilter}
                      onChange={(e) => {
                        setSelectedClassFilter(e.target.value);
                        setSelectedStudentId('');
                      }}
                      className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-bold text-[#17365D]"
                    >
                      <option value="ALL">Tất cả các lớp ({validStudents.length} học sinh)</option>
                      {classOptions.map((cls) => (
                        <option key={cls.key} value={cls.key}>
                          {cls.label} ({cls.count} HS)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#0D47A1] mb-1">
                      Tìm nhanh tên của em:
                    </label>
                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={studentSearchText}
                        onChange={(e) => setStudentSearchText(e.target.value)}
                        placeholder="Gõ tên học sinh để tìm..."
                        className="w-full pl-9 pr-3 py-2.5 bg-white border border-slate-300 rounded-xl text-sm"
                      />
                    </div>
                  </div>
                </div>

                {/* Step 1: Select exact student from the list */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="block text-sm font-bold text-[#0D47A1]">
                      Bước 1: Chọn đúng Họ và tên Học sinh trong danh sách (*):
                    </label>
                    {onRefreshStudents && (
                      <button
                        type="button"
                        onClick={() => void onRefreshStudents()}
                        disabled={isLoadingStudents}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F4F8FC] hover:bg-blue-50 border border-slate-200 text-[11px] font-bold text-[#0D47A1] cursor-pointer shrink-0 disabled:opacity-60"
                        title="Tải lại danh sách học sinh"
                      >
                        <RefreshCw className={`w-3 h-3 ${isLoadingStudents ? 'animate-spin' : ''}`} />
                        <span>{isLoadingStudents ? 'Đang tải...' : 'Tải lại'}</span>
                      </button>
                    )}
                  </div>

                  {isLoadingStudents && validStudents.length === 0 ? (
                    <div className="p-5 rounded-xl bg-blue-50 border border-blue-200 text-[#0D47A1] text-xs sm:text-sm font-bold flex items-center justify-center gap-2.5">
                      <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
                      <span>Đang tải danh sách học sinh từ hệ thống, vui lòng chờ giây lát...</span>
                    </div>
                  ) : validStudents.length === 0 ? (
                    <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs sm:text-sm font-bold space-y-2.5">
                      <p>
                        Hiện chưa có danh sách học sinh trong hệ thống. Vui lòng nhấn Tải lại hoặc
                        liên hệ Giáo viên để cập nhật danh sách lớp.
                      </p>
                      {onRefreshStudents && (
                        <button
                          type="button"
                          onClick={() => void onRefreshStudents()}
                          className="px-3.5 py-2 rounded-lg bg-[#0D47A1] hover:bg-[#168BFA] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Tải lại danh sách học sinh</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <>
                      <select
                        value={selectedStudentId}
                        onChange={(e) => {
                          setSelectedStudentId(e.target.value);
                          setStudentError('');
                        }}
                        className="w-full px-3.5 py-3 bg-white border-2 border-[#168BFA] rounded-xl text-sm sm:text-base font-bold text-[#0D47A1] focus:outline-none focus:ring-2 focus:ring-[#0D47A1]"
                      >
                        <option value="">
                          -- Chạm vào đây để chọn tên học sinh ({filteredStudents.length} HS) --
                        </option>
                        {filteredStudents.map((st, idx) => (
                          <option key={st.id} value={st.id}>
                            {idx + 1}. {st.fullName} — {st.className} (Mã: {st.studentCode})
                          </option>
                        ))}
                      </select>

                      {/* Visual Scrollable Student List for Easy Touch on Mobile */}
                      <div className="mt-2.5 border border-slate-200 rounded-xl overflow-hidden bg-white">
                        <div className="bg-slate-100 px-3.5 py-2 text-xs font-bold text-slate-700 flex items-center justify-between border-b border-slate-200">
                          <span>Hoặc chạm trực tiếp vào tên của em bên dưới:</span>
                          <span className="text-[#0D47A1]">{filteredStudents.length} HS</span>
                        </div>
                        <div className="max-h-52 sm:max-h-48 overflow-y-auto divide-y divide-slate-100">
                          {filteredStudents.length === 0 ? (
                            <div className="p-4 text-center space-y-2">
                              <p className="text-xs sm:text-sm text-slate-500">
                                Không tìm thấy học sinh phù hợp với lớp hoặc từ khóa đang lọc.
                              </p>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedClassFilter('ALL');
                                  setStudentSearchText('');
                                }}
                                className="px-3 py-1.5 rounded-lg bg-[#0D47A1] text-white text-xs font-bold cursor-pointer"
                              >
                                Hiện tất cả {validStudents.length} học sinh
                              </button>
                            </div>
                          ) : (
                            filteredStudents.map((st, index) => {
                              const isSelected = st.id === selectedStudentId;
                              return (
                                <button
                                  key={st.id}
                                  type="button"
                                  onClick={() => {
                                    setSelectedStudentId(st.id);
                                    setStudentError('');
                                  }}
                                  className={`w-full px-3.5 py-2.5 sm:py-2 text-left text-xs sm:text-sm flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                    isSelected
                                      ? 'bg-[#0D47A1] text-white font-bold'
                                      : 'hover:bg-blue-50 text-[#17365D]'
                                  }`}
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span
                                      className={`w-6 text-right tabular-nums shrink-0 ${
                                        isSelected ? 'text-[#00C8FF]' : 'text-slate-400'
                                      }`}
                                    >
                                      {index + 1}.
                                    </span>
                                    <span className="font-bold truncate">{st.fullName}</span>
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <span
                                      className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                                        isSelected
                                          ? 'bg-white/20 text-white'
                                          : 'bg-[#F4F8FC] text-[#0D47A1]'
                                      }`}
                                    >
                                      {st.className}
                                    </span>
                                    <span
                                      className={`text-[11px] tabular-nums hidden sm:inline ${
                                        isSelected ? 'text-blue-100' : 'text-slate-500'
                                      }`}
                                    >
                                      ({st.studentCode})
                                    </span>
                                  </div>
                                </button>
                              );
                            })
                          )}
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {/* Selected Student Info Badge */}
                {selectedStudent && (
                  <div className="p-3.5 rounded-xl bg-emerald-50 border-2 border-emerald-400 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
                      <div className="text-xs sm:text-sm">
                        <p className="font-bold text-emerald-950">
                          Học sinh: {selectedStudent.fullName}
                        </p>
                        <p className="text-emerald-800 text-xs">
                          Lớp: <strong>{selectedStudent.className}</strong> · Mã HS:{' '}
                          <strong>{selectedStudent.studentCode}</strong>
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Step 2: Enter Student Login Code */}
                <div>
                  <label className="block text-sm font-bold text-[#0D47A1] mb-1.5">
                    Bước 2: Nhập Mã đăng nhập để vào làm bài thi (*):
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showStudentPass ? 'text' : 'password'}
                      value={studentLoginCode}
                      onChange={(e) => {
                        setStudentLoginCode(e.target.value);
                        setStudentError('');
                      }}
                      placeholder="Nhập Mã đăng nhập của em..."
                      className="w-full pl-10 pr-10 py-3 bg-white border-2 border-slate-300 focus:border-[#0D47A1] rounded-xl text-base font-bold text-[#17365D] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowStudentPass(!showStudentPass)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-[#0D47A1] cursor-pointer"
                      title={showStudentPass ? 'Ẩn mã đăng nhập' : 'Hiện mã đăng nhập'}
                    >
                      {showStudentPass ? (
                        <EyeOff className="w-5 h-5" />
                      ) : (
                        <Eye className="w-5 h-5" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-3.5 px-5 bg-[#FF8A00] hover:bg-[#e67c00] active:bg-[#d97500] text-white rounded-xl text-base font-bold shadow-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <PlayCircle className="w-5 h-5 shrink-0" />
                  <span>VÀO LÀM BÀI THI NGAY</span>
                </button>
              </form>
            </div>

            <div className="bg-[#F4F8FC] px-4 sm:px-6 py-3 border-t border-slate-200 text-xs text-slate-600 flex items-center justify-between">
              <span>Phòng thi trực tuyến bảo mật</span>
              <span className="font-bold text-[#0D47A1]">Tự động lưu & Chấm điểm</span>
            </div>
          </div>

          {/* ===============================================================
              WINDOW 2: TEACHER MAIN DASHBOARD LOGIN WINDOW (5 columns on lg)
          =============================================================== */}
          {!studentOnlyAppMode && (
            <div
              className={`${
                mobileActiveWindow === 'teacher' ? 'flex' : 'hidden lg:flex'
              } lg:col-span-5 bg-white rounded-2xl border-2 border-[#0D47A1] shadow-md overflow-hidden flex-col justify-between`}
            >
              <div>
                {/* Window Title Bar */}
                <div className="bg-[#0D47A1] text-white px-4 sm:px-6 py-3.5 sm:py-4 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="p-2 sm:p-2.5 rounded-xl bg-white/15 shrink-0">
                      <ShieldCheck className="w-5 h-5 sm:w-6 sm:h-6 text-[#FF8A00]" />
                    </div>
                    <div>
                      <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[#00C8FF] block">
                        Cửa sổ đăng nhập Giáo viên
                      </span>
                      <h3 className="text-base sm:text-lg font-bold text-white leading-tight">
                        ĐĂNG NHẬP GIÁO VIÊN & TRANG CHÍNH
                      </h3>
                    </div>
                  </div>
                </div>

                <form onSubmit={handleTeacherSubmit} className="p-4 sm:p-6 space-y-4">
                  {/* Teacher Profile Card */}
                  <div className="p-3.5 sm:p-4 rounded-xl bg-[#F4F8FC] border border-blue-200 flex items-center gap-3.5">
                    <TeacherAvatarSvg className="w-11 h-11 sm:w-12 sm:h-12 shrink-0" />
                    <div className="text-xs space-y-0.5">
                      <p className="text-sm font-bold text-[#0D47A1]">
                        Giáo viên: Nguyễn Tiến Dương
                      </p>
                      <p className="text-slate-600 font-semibold">
                        Trường THPT Thanh Hòa · Môn Tin học
                      </p>
                    </div>
                  </div>

                  {teacherError && (
                    <div className="p-3.5 rounded-xl bg-red-50 border border-red-300 text-red-900 text-xs sm:text-sm font-bold flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                      <span>{teacherError}</span>
                    </div>
                  )}

                  <div>
                    <label className="block text-sm font-bold text-[#0D47A1] mb-1.5">
                      Tài khoản / Email Giáo viên (*):
                    </label>
                    <div className="relative">
                      <UserCheck className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={teacherUsername}
                        onChange={(e) => {
                          setTeacherUsername(e.target.value);
                          setTeacherError('');
                        }}
                        placeholder="Nhập Email hoặc tên tài khoản giáo viên..."
                        className="w-full pl-10 pr-3.5 py-3 bg-white border-2 border-slate-300 focus:border-[#0D47A1] rounded-xl text-base font-bold text-[#17365D] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-bold text-[#0D47A1] mb-1.5">
                      Mật khẩu quản trị Giáo viên (*):
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showTeacherPass ? 'text' : 'password'}
                        value={teacherPassword}
                        onChange={(e) => {
                          setTeacherPassword(e.target.value);
                          setTeacherError('');
                        }}
                        placeholder="Nhập mật khẩu quản trị..."
                        className="w-full pl-10 pr-10 py-3 bg-white border-2 border-slate-300 focus:border-[#0D47A1] rounded-xl text-base font-bold text-[#17365D] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowTeacherPass(!showTeacherPass)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-[#0D47A1] cursor-pointer"
                        title={showTeacherPass ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                      >
                        {showTeacherPass ? (
                          <EyeOff className="w-5 h-5" />
                        ) : (
                          <Eye className="w-5 h-5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200 text-xs text-slate-700 space-y-1">
                    <p className="font-bold text-[#0D47A1] flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>Chức năng Trang chính Quản trị Giáo viên:</span>
                    </p>
                    <ul className="list-disc list-inside text-[11px] space-y-0.5 text-slate-600">
                      <li>Quản lý Lớp học & Nhập danh sách Học sinh từ Excel</li>
                      <li>Ngân hàng câu hỏi chuẩn GDPT 2018 & Tạo đề theo Ma trận</li>
                      <li>Giao bài kiểm tra trực tuyến, chấm điểm & xuất báo cáo</li>
                    </ul>
                  </div>

                  <button
                    type="submit"
                    className="w-full py-3.5 px-5 bg-[#0D47A1] hover:bg-[#168BFA] text-white rounded-xl text-base font-bold shadow-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <LogIn className="w-5 h-5 shrink-0" />
                    <span>ĐĂNG NHẬP TRANG CHÍNH GIÁO VIÊN</span>
                  </button>
                </form>
              </div>

              <div className="bg-[#F4F8FC] px-4 sm:px-6 py-3 border-t border-slate-200 text-xs text-slate-600 flex items-center justify-between">
                <span>Quyền Quản trị viên hệ thống</span>
                <span className="font-bold text-emerald-700">● Đồng bộ trực tuyến</span>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className="bg-white border-t border-slate-200 py-3 px-4 text-center text-xs text-slate-600 flex flex-col sm:flex-row items-center justify-center gap-2">
        <span>
          <strong>TIN HỌC THPT THANH HÒA</strong> — Trường THPT Thanh Hòa, Xã Thiện Hưng, TP. Đồng
          Nai · Giáo viên: <strong>Nguyễn Tiến Dương</strong>
        </span>
        {studentOnlyAppMode ? (
          <button
            type="button"
            onClick={() => {
              setStudentOnlyAppMode(false);
              setMobileActiveWindow('teacher');
            }}
            className="text-[11px] font-bold text-[#0D47A1] underline cursor-pointer"
          >
            Dành cho Giáo viên
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              setStudentOnlyAppMode(true);
              setMobileActiveWindow('student');
            }}
            className="text-[11px] font-bold text-[#168BFA] underline cursor-pointer"
          >
            Xem chế độ App Học sinh
          </button>
        )}
      </footer>
    </div>
  );
};

