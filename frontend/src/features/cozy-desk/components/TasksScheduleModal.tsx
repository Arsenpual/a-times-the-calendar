import { useState } from 'react';
import { Calendar, Clock, MapPin, Repeat, Star, X } from 'lucide-react';
import type { GoogleTaskList } from '../types/game';
import {
  getLocalDateIso,
  type TaskRepeatRule,
} from '../lib/googleTasksLocalMeta';

export interface ScheduleFormValue {
  dueDate: string;
  dueTime: string;
  repeatRule: TaskRepeatRule;
  location: string;
}

export function TasksScheduleModal({
  title,
  initialValue,
  onSave,
  onClose,
}: {
  title: string;
  initialValue: ScheduleFormValue;
  onSave: (value: ScheduleFormValue) => void;
  onClose: () => void;
}) {
  const [dueDate, setDueDate] = useState(initialValue.dueDate);
  const [dueTime, setDueTime] = useState(initialValue.dueTime);
  const [repeatRule, setRepeatRule] = useState<TaskRepeatRule>(
    initialValue.repeatRule || 'none'
  );
  const [location, setLocation] = useState(initialValue.location);

  const todayIso = getLocalDateIso(0);
  const tomorrowIso = getLocalDateIso(1);
  const nextWeekIso = getLocalDateIso(7);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      dueDate: dueDate.trim(),
      dueTime: dueTime.trim(),
      repeatRule: dueDate.trim() ? repeatRule : 'none',
      location: location.trim(),
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ตั้งวัน เวลา และนัดหมาย"
      onClick={onClose}
      className="gtasks-dialog-backdrop"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="gtasks-dialog gtasks-dialog--sm"
      >
        <div className="gtasks-dialog-head">
          <div className="min-w-0">
            <h3 className="gtasks-dialog-title">วัน เวลา และนัดหมาย</h3>
            {title && (
              <p className="mt-0.5 truncate text-xs gtasks-text-muted">{title}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างตั้งเวลา"
            className="gtasks-icon-btn gtasks-icon-btn--sm"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="gtasks-dialog-body">
          {/* Quick Date Selection */}
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-xs font-medium gtasks-text-label">
              <Calendar className="h-4 w-4 gtasks-icon-blue" />
              <span>วันที่ครบกำหนด / วันนัดหมาย</span>
            </label>
            <div className="flex flex-wrap gap-1.5">
              {[
                { label: 'วันนี้', value: todayIso },
                { label: 'พรุ่งนี้', value: tomorrowIso },
                { label: 'สัปดาห์หน้า', value: nextWeekIso },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setDueDate(preset.value)}
                  className={`gtasks-chip-btn ${
                    dueDate === preset.value ? 'gtasks-chip-btn--active' : ''
                  }`}
                >
                  {preset.label}
                </button>
              ))}
              {dueDate && (
                <button
                  type="button"
                  onClick={() => {
                    setDueDate('');
                    setDueTime('');
                    setRepeatRule('none');
                  }}
                  className="gtasks-pill-btn gtasks-pill-btn--ghost gtasks-pill-btn--sm gtasks-text-danger"
                >
                  ล้างวันที่
                </button>
              )}
            </div>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="gtasks-field gtasks-field--lg tabular-nums"
            />
          </div>

          {/* Appointment Time */}
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-xs font-medium gtasks-text-label">
              <Clock className="h-4 w-4 gtasks-icon-blue" />
              <span>เวลานัดหมาย (ไม่บังคับ)</span>
            </label>
            <div className="flex items-center gap-2">
              <input
                type="time"
                value={dueTime}
                onChange={(e) => {
                  setDueTime(e.target.value);
                  if (e.target.value && !dueDate) {
                    setDueDate(todayIso);
                  }
                }}
                className="gtasks-field gtasks-field--lg flex-1 tabular-nums"
              />
              {dueTime && (
                <button
                  type="button"
                  onClick={() => setDueTime('')}
                  className="gtasks-pill-btn gtasks-pill-btn--sm"
                >
                  ล้างเวลา
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {['09:00', '13:00', '17:00', '20:00'].map((presetTime) => (
                <button
                  key={presetTime}
                  type="button"
                  onClick={() => {
                    setDueTime(presetTime);
                    if (!dueDate) setDueDate(todayIso);
                  }}
                  className={`gtasks-chip-btn tabular-nums ${
                    dueTime === presetTime ? 'gtasks-chip-btn--active' : ''
                  }`}
                >
                  {presetTime} น.
                </button>
              ))}
            </div>
          </div>

          {/* Repeat */}
          <div className="space-y-1.5">
            <label className="flex items-center gap-2 text-xs font-medium gtasks-text-label">
              <Repeat className="h-4 w-4 gtasks-icon-blue" />
              <span>การเกิดซ้ำ</span>
            </label>
            <select
              value={repeatRule}
              onChange={(e) => {
                const next = e.target.value as TaskRepeatRule;
                setRepeatRule(next);
                if (next !== 'none' && !dueDate) setDueDate(todayIso);
              }}
              className="gtasks-field gtasks-field--lg"
            >
              <option value="none">ไม่เกิดซ้ำ</option>
              <option value="daily">ทุกวัน</option>
              <option value="weekly">ทุกสัปดาห์</option>
              <option value="monthly">ทุกเดือน</option>
              <option value="yearly">ทุกปี</option>
            </select>
          </div>

          {/* Appointment Location */}
          <div className="space-y-1.5">
            <label className="flex items-center gap-2 text-xs font-medium gtasks-text-label">
              <MapPin className="h-4 w-4 gtasks-icon-blue" />
              <span>สถานที่หรือจุดนัดหมาย (ไม่บังคับ)</span>
            </label>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="เช่น ห้องประชุม, Google Meet, คลินิก..."
              className="gtasks-field gtasks-field--lg"
            />
          </div>
        </div>

        <div className="gtasks-dialog-foot">
          <button
            type="button"
            onClick={onClose}
            className="gtasks-pill-btn gtasks-pill-btn--blue-ghost"
          >
            ยกเลิก
          </button>
          <button
            type="submit"
            className="gtasks-pill-btn gtasks-pill-btn--primary"
          >
            เสร็จสิ้น
          </button>
        </div>
      </form>
    </div>
  );
}

export function QuickCreateTaskModal({
  taskLists,
  defaultListId,
  defaultStarred = false,
  isSaving,
  onCreate,
  onClose,
}: {
  taskLists: GoogleTaskList[];
  defaultListId: string;
  defaultStarred?: boolean;
  isSaving: boolean;
  onCreate: (payload: {
    listId: string;
    title: string;
    notes: string;
    dueDate: string;
    dueTime: string;
    repeatRule: TaskRepeatRule;
    location: string;
    starred: boolean;
  }) => Promise<void>;
  onClose: () => void;
}) {
  const [listId, setListId] = useState(defaultListId || taskLists[0]?.id || '');
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [dueTime, setDueTime] = useState('');
  const [repeatRule, setRepeatRule] = useState<TaskRepeatRule>('none');
  const [location, setLocation] = useState('');
  const [starred, setStarred] = useState(defaultStarred);

  const todayIso = getLocalDateIso(0);
  const tomorrowIso = getLocalDateIso(1);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !listId || isSaving) return;
    await onCreate({
      listId,
      title: title.trim(),
      notes: notes.trim(),
      dueDate: dueDate.trim(),
      dueTime: dueTime.trim(),
      repeatRule: dueDate.trim() ? repeatRule : 'none',
      location: location.trim(),
      starred,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="สร้างงานใหม่"
      onClick={onClose}
      className="gtasks-dialog-backdrop"
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        onClick={(e) => e.stopPropagation()}
        className="gtasks-dialog"
      >
        <div className="gtasks-dialog-head">
          <h3 className="gtasks-dialog-title">สร้างงานใหม่</h3>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setStarred((prev) => !prev)}
              title={starred ? 'นำดาวออก' : 'ติดดาวงานนี้'}
              className={`gtasks-icon-btn gtasks-icon-btn--sm ${
                starred ? 'gtasks-row-action-btn--starred' : ''
              }`}
            >
              <Star className={`h-4 w-4 ${starred ? 'fill-current' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="ปิด"
              className="gtasks-icon-btn gtasks-icon-btn--sm"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="gtasks-dialog-body">
          <input
            type="text"
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="เพิ่มชื่องาน"
            className="gtasks-field gtasks-field--lg font-medium"
          />

          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="เพิ่มรายละเอียด"
            className="gtasks-field h-auto resize-none py-2"
          />

          {/* Schedule box */}
          <div className="gtasks-inline-schedule-box">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setDueDate(todayIso)}
                className={`gtasks-chip-btn ${
                  dueDate === todayIso ? 'gtasks-chip-btn--active' : ''
                }`}
              >
                วันนี้
              </button>
              <button
                type="button"
                onClick={() => setDueDate(tomorrowIso)}
                className={`gtasks-chip-btn ${
                  dueDate === tomorrowIso ? 'gtasks-chip-btn--active' : ''
                }`}
              >
                พรุ่งนี้
              </button>
              {(dueDate || dueTime) && (
                <button
                  type="button"
                  onClick={() => {
                    setDueDate('');
                    setDueTime('');
                    setRepeatRule('none');
                  }}
                  className="gtasks-pill-btn gtasks-pill-btn--ghost gtasks-pill-btn--sm gtasks-text-danger"
                >
                  ล้างวันเวลา
                </button>
              )}
            </div>

            <div className="gtasks-grid-2">
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                aria-label="วันที่"
                className="gtasks-field tabular-nums"
              />
              <input
                type="time"
                value={dueTime}
                onChange={(e) => {
                  setDueTime(e.target.value);
                  if (e.target.value && !dueDate) setDueDate(todayIso);
                }}
                aria-label="เวลา"
                className="gtasks-field tabular-nums"
              />
            </div>

            <div className="gtasks-grid-2">
              <select
                value={repeatRule}
                onChange={(e) => {
                  const next = e.target.value as TaskRepeatRule;
                  setRepeatRule(next);
                  if (next !== 'none' && !dueDate) setDueDate(todayIso);
                }}
                aria-label="การเกิดซ้ำ"
                className="gtasks-field"
              >
                <option value="none">ไม่เกิดซ้ำ</option>
                <option value="daily">เกิดซ้ำทุกวัน</option>
                <option value="weekly">เกิดซ้ำทุกสัปดาห์</option>
                <option value="monthly">เกิดซ้ำทุกเดือน</option>
                <option value="yearly">เกิดซ้ำทุกปี</option>
              </select>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="สถานที่นัดหมาย"
                className="gtasks-field"
              />
            </div>
          </div>

          {/* Target list selector */}
          <div className="flex items-center justify-between gap-3">
            <label className="text-xs font-medium gtasks-text-muted">ชุดรายการ</label>
            <select
              value={listId}
              onChange={(e) => setListId(e.target.value)}
              className="gtasks-field max-w-[230px] flex-1 font-medium"
            >
              {taskLists.map((list) => (
                <option key={list.id} value={list.id}>
                  {list.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="gtasks-dialog-foot">
          <button
            type="button"
            onClick={onClose}
            className="gtasks-pill-btn gtasks-pill-btn--ghost"
          >
            ยกเลิก
          </button>
          <button
            type="submit"
            disabled={!title.trim() || !listId || isSaving}
            className="gtasks-pill-btn gtasks-pill-btn--primary"
          >
            {isSaving ? 'กำลังบันทึก...' : 'บันทึก'}
          </button>
        </div>
      </form>
    </div>
  );
}
