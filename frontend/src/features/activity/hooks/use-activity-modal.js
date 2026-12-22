import { useCallback, useEffect, useRef, useState } from "react";
import { getActivity } from "../../../shared/api/google-calendar.js";
import { normalizeActivityId } from "../../../shared/lib/id-utils.js";

/**
 * Owns ActivityModal's open/closed state and the three ways it gets
 * opened: creating a new activity, editing an existing one, and editing
 * an entire recurring series (which needs an extra network round-trip to
 * fetch the series' master event first).
 *
 * Takes calendarAccessToken and lockedActivities as inputs (from useAuth
 * and useCalendarData respectively) since opening for edit/series needs
 * to check the lock state and, for series editing, make a Calendar API
 * call. setError is shared with the rest of the app's single error
 * banner, same as every other hook here.
 */
export function useActivityModal({ calendarAccessToken, lockedActivities, setError }) {
  const pendingRequest = useRef(0);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; pendingRequest.current++; };
  }, []);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalDefaultDate, setModalDefaultDate] = useState(null);
  const [modalDefaultEnd, setModalDefaultEnd] = useState(null);
  const [modalDefaultTitle, setModalDefaultTitle] = useState("");
  const [modalInitialDraft, setModalInitialDraft] = useState(null);
  const [modalInitialWarning, setModalInitialWarning] = useState("");
  const [modalMissingFields, setModalMissingFields] = useState([]);
  const [modalEditingActivity, setModalEditingActivity] = useState(null);
  const [modalEditingAsSeries, setModalEditingAsSeries] = useState(false);
  // `ActivityModal` keeps its own form state while it is mounted.  Give every
  // open action a fresh session so a successfully saved "new activity" form
  // can never show the values from the activity created just before it.
  const [modalSessionId, setModalSessionId] = useState(0);

  /**
   * Opens the "add activity" modal prefilled with the actual current
   * date/time — the given `day` supplies the calendar date, but the clock
   * time always comes from `new Date()` at the moment the button is
   * pressed, so a new activity defaults to "now" instead of midnight.
   */
  const openAddActivity = useCallback((day, { preserveTime = false, end = null, title = "", warning = "", missingFields = [], initialDraft = null } = {}) => {
    pendingRequest.current++;
    setModalSessionId((current) => current + 1);
    const now = new Date();
    const base = day || now;
    const combined = preserveTime
      ? new Date(base)
      : new Date(base.getFullYear(), base.getMonth(), base.getDate(), now.getHours(), now.getMinutes());
    setModalDefaultDate(combined);
    setModalDefaultEnd(end ? new Date(end) : null);
    setModalDefaultTitle(title);
    setModalInitialDraft(initialDraft);
    setModalInitialWarning(warning);
    setModalMissingFields(missingFields);
    setModalEditingActivity(null);
    setModalEditingAsSeries(false);
    setModalOpen(true);
  }, []);

  const openEditActivity = useCallback(
    (activity, { asSeries = false } = {}) => {
      pendingRequest.current++;
      if (lockedActivities[normalizeActivityId(activity.id)]) {
        setError("กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนแก้ไขหรือลบ");
        return;
      }
      setModalSessionId((current) => current + 1);
      setModalDefaultDate(null);
      setModalDefaultEnd(null);
      setModalDefaultTitle("");
      setModalInitialDraft(null);
      setModalInitialWarning("");
      setModalMissingFields([]);
      setModalEditingActivity(activity);
      setModalEditingAsSeries(Boolean(asSeries));
      setModalOpen(true);
    },
    [lockedActivities, setError]
  );

  const openEditActivityById = useCallback(async (activityId) => {
    if (!calendarAccessToken || !activityId) return;
    const request = ++pendingRequest.current;
    try {
      const activity = await getActivity(calendarAccessToken, activityId);
      if (!alive.current || request !== pendingRequest.current) return;
      if (lockedActivities[normalizeActivityId(activity.id)]) {
        setError("กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนแก้ไขหรือลบ");
        return;
      }
      setModalSessionId((current) => current + 1);
      setModalDefaultDate(null);
      setModalDefaultEnd(null);
      setModalDefaultTitle("");
      setModalInitialDraft(null);
      setModalInitialWarning("");
      setModalMissingFields([]);
      setModalEditingActivity(activity);
      setModalEditingAsSeries(false);
      setModalOpen(true);
    } catch (error) {
      if (!alive.current || request !== pendingRequest.current) return;
      setError("ไม่สามารถโหลดกิจกรรมสำหรับแก้ไขได้: " + error.message);
    }
  }, [calendarAccessToken, lockedActivities, setError]);

  const closeModal = useCallback(() => {
    pendingRequest.current++;
    setModalOpen(false);
    setModalEditingActivity(null);
    setModalDefaultDate(null);
    setModalDefaultEnd(null);
    setModalDefaultTitle("");
    setModalInitialDraft(null);
    setModalInitialWarning("");
    setModalMissingFields([]);
    setModalEditingAsSeries(false);
  }, []);

  /**
   * เปิด ActivityModal แก้ไขทั้งชุด recurring โดยโหลด master event
   * (recurringEventId) แล้วส่งเป็น initialActivity — Google Calendar
   * จะ apply การแก้ไขไปยังทุก occurrence ที่ยังไม่ได้ถูก override แยก
   */
  const handleEditSeries = useCallback(
    async (activity) => {
      if (!calendarAccessToken) {
        setError("กรุณาเชื่อม Google Calendar ก่อนแก้ไขกิจกรรมทั้งชุด");
        return false;
      }
      const masterId =
        activity?.recurringEventId ||
        (Array.isArray(activity?.recurrence) && activity.recurrence.length > 0 ? activity.id : null);
      if (!masterId) {
        setError("ไม่พบรหัสชุดกิจกรรมทำซ้ำสำหรับแก้ไขทั้งชุด");
        return false;
      }
      const request = ++pendingRequest.current;
      if (
        lockedActivities[normalizeActivityId(activity.id)] ||
        lockedActivities[normalizeActivityId(masterId)]
      ) {
        setError("กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนแก้ไข");
        return false;
      }
      try {
        const masterEvent = await getActivity(calendarAccessToken, masterId);
        if (!alive.current || request !== pendingRequest.current) return false;
        setModalSessionId((current) => current + 1);
        setModalDefaultDate(null);
        setModalDefaultEnd(null);
        setModalDefaultTitle("");
        setModalInitialDraft(null);
        setModalInitialWarning("");
        setModalMissingFields([]);
        setModalEditingActivity(masterEvent);
        setModalEditingAsSeries(true);
        setModalOpen(true);
        return true;
      } catch (e) {
        if (!alive.current || request !== pendingRequest.current) return false;
        setError("โหลดข้อมูลชุดกิจกรรมไม่สำเร็จ: " + e.message);
        throw e;
      }
    },
    [calendarAccessToken, lockedActivities, setError]
  );

  return {
    modalOpen,
    modalDefaultDate,
    modalDefaultEnd,
    modalDefaultTitle,
    modalInitialDraft,
    modalInitialWarning,
    modalMissingFields,
    modalEditingActivity,
    modalEditingAsSeries,
    modalSessionId,
    openAddActivity,
    openEditActivity,
    openEditActivityById,
    closeModal,
    handleEditSeries
  };
}
