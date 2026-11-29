import { useEffect, useRef, useState } from 'react';
import { Clock } from 'lucide-react';
import { normalizeSingleTime24h } from '../api/sleepLogsApi';

const BEDTIME_QUICK_PRESETS = ['21:00', '22:00', '22:30', '23:00', '23:30', '00:00', '01:00', '02:00'];
const WAKETIME_QUICK_PRESETS = ['05:00', '05:30', '06:00', '06:30', '07:00', '07:30', '08:00', '09:00'];
const HOURS_24 = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES_60 = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

export function SleepTimeFieldInput({
  id,
  kind,
  placeholder,
  value,
  onChange,
}: {
  id: string;
  kind: 'bedtime' | 'wakeTime';
  placeholder: string;
  value: string;
  onChange: (rawValue: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const normalized = normalizeSingleTime24h(value);
  const [selectedHour, selectedMinute] = normalized
    ? normalized.split(':')
    : [kind === 'bedtime' ? '22' : '06', '00'];
  const presets = kind === 'bedtime' ? BEDTIME_QUICK_PRESETS : WAKETIME_QUICK_PRESETS;
  const label = kind === 'bedtime' ? 'เลือกเวลาเข้านอนด้วยเมาส์' : 'เลือกเวลาตื่นนอนด้วยเมาส์';

  return (
    <div
      ref={containerRef}
      className={`cozy-sleep-time-field${open ? ' cozy-sleep-time-field--open' : ''}`}
    >
      <input
        id={id}
        type="text"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="cozy-sleep-time-input"
      />
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`cozy-sleep-time-trigger${open ? ' cozy-sleep-time-trigger--active' : ''}`}
      >
        <Clock className="h-3.5 w-3.5 shrink-0" />
      </button>

      {open && (
        <div className="cozy-sleep-time-popover">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[#E0E7FF]">
              {kind === 'bedtime' ? 'เลือกเวลาเข้านอน' : 'เลือกเวลาตื่นนอน'}
            </span>
            <span className="font-mono text-xs font-semibold tabular-nums text-[#A5B4FC]">
              {normalized ?? `${selectedHour}:${selectedMinute}`}
            </span>
          </div>

          <div className="cozy-sleep-time-presets">
            {presets.map((preset) => {
              const active = normalized === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    onChange(preset);
                    setOpen(false);
                  }}
                  className={`cozy-sleep-time-preset${active ? ' cozy-sleep-time-preset--active' : ''}`}
                >
                  {preset}
                </button>
              );
            })}
          </div>

          <div className="cozy-sleep-time-columns">
            <div>
              <div className="mb-1 text-center text-[10px] font-medium text-[#9C9084]">
                ชั่วโมง (00–23)
              </div>
              <div className="cozy-sleep-time-grid cozy-sleep-scroll">
                {HOURS_24.map((hr) => {
                  const active = selectedHour === hr;
                  return (
                    <button
                      key={hr}
                      type="button"
                      onClick={() => onChange(`${hr}:${selectedMinute}`)}
                      className={`cozy-sleep-time-cell${active ? ' cozy-sleep-time-cell--active' : ''}`}
                    >
                      {hr}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="mb-1 text-center text-[10px] font-medium text-[#9C9084]">
                นาที (00–59)
              </div>
              <div className="cozy-sleep-time-grid cozy-sleep-scroll">
                {MINUTES_60.map((min) => {
                  const active = selectedMinute === min;
                  return (
                    <button
                      key={min}
                      type="button"
                      onClick={() => onChange(`${selectedHour}:${min}`)}
                      className={`cozy-sleep-time-cell${active ? ' cozy-sleep-time-cell--active' : ''}`}
                    >
                      {min}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="cozy-sleep-time-footer">
            <button
              type="button"
              onClick={() => {
                if (!normalized) {
                  onChange(`${selectedHour}:${selectedMinute}`);
                }
                setOpen(false);
              }}
              className="cursor-pointer rounded-md bg-[#4F46E5] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#4338CA]"
            >
              ตกลง
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
