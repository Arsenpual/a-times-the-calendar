export function createActivityMetadataActions({
  lockedActivities,
  setLockedActivities,
  setActivityLocked,
  fetchLockedActivities,
  setError,
  checkConflict,
  setActivityCategoryMap,
  assignActivityCategory,
  fetchActivityCategoryMap,
  setActivitySheetMap,
  setActivitySheets,
  fetchActivitySheetMap,
  setActivityTagMap,
  setActivityTags,
  fetchActivityTagMap,
  createCategory,
  updateCategory,
  deleteCategory,
  setCategories
}) {
  const handleToggleLock = async (activityId, locked) => {
    setLockedActivities((previous) => {
      const next = { ...previous };
      if (locked) next[activityId] = true;
      else delete next[activityId];
      return next;
    });
    try {
      await setActivityLocked(activityId, locked);
    } catch (error) {
      setError(`${locked ? "ล็อก" : "ปลดล็อก"}กิจกรรมไม่สำเร็จ: ${error.message}`);
      fetchLockedActivities().then(setLockedActivities).catch(() => {});
    }
  };

  const handleAssignCategory = async (activityId, categoryId) => {
    if (lockedActivities[activityId]) {
      setError("กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนเปลี่ยนหมวดหมู่");
      return;
    }
    setActivityCategoryMap((previous) => {
      const next = { ...previous };
      if (categoryId) next[activityId] = categoryId;
      else delete next[activityId];
      return next;
    });
    try {
      const [conflict] = await Promise.all([
        checkConflict(activityId),
        assignActivityCategory(activityId, categoryId)
      ]);
      if (conflict) {
        setError("กิจกรรมนี้ถูกแก้ไขที่อื่นหลังจากโหลดข้อมูลล่าสุด — บันทึกทับข้อมูลนั้นแล้ว");
      }
    } catch (error) {
      setError(`บันทึกหมวดหมู่ไม่สำเร็จ: ${error.message}`);
      fetchActivityCategoryMap().then(setActivityCategoryMap).catch(() => {});
    }
  };

  const handleSetActivitySheets = async (activityId, sheets) => {
    const normalizedId = typeof activityId === "string" ? activityId.replace(/_\d{8}T\d{6}Z$/, "") : activityId;
    if (lockedActivities[activityId] || lockedActivities[normalizedId]) {
      setError("กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนแก้ไขลิ้งค์แนบ");
      return false;
    }
    const cleanSheets = Array.isArray(sheets) ? sheets : [];
    setActivitySheetMap?.((previous) => {
      const next = { ...previous };
      if (cleanSheets.length > 0) next[activityId] = cleanSheets;
      else delete next[activityId];
      return next;
    });
    try {
      const result = await setActivitySheets?.(activityId, cleanSheets);
      if (result && Array.isArray(result.sheets)) {
        setActivitySheetMap?.((previous) => {
          const next = { ...previous };
          if (result.sheets.length > 0) next[activityId] = result.sheets;
          else delete next[activityId];
          return next;
        });
      }
      return true;
    } catch (error) {
      setError(`บันทึกลิ้งค์แนบไม่สำเร็จ: ${error.message}`);
      fetchActivitySheetMap?.().then(setActivitySheetMap).catch(() => {});
      return false;
    }
  };

  const handleCreateCategory = async (name, color) => {
    const newCategory = await createCategory(name, color);
    setCategories((previous) => [...previous, newCategory]);
    return newCategory;
  };

  const handleUpdateCategoryColor = async (id, color) => {
    const updated = await updateCategory(id, color);
    setCategories(previous => previous.map(category => category.id === id ? updated : category));
    return updated;
  };

  const handleDeleteCategory = async (categoryId) => {
    await deleteCategory(categoryId);
    setCategories((previous) => previous.filter((category) => category.id !== categoryId));
    setActivityCategoryMap((previous) => {
      const next = { ...previous };
      for (const activityId of Object.keys(next)) {
        if (next[activityId] === categoryId) delete next[activityId];
      }
      return next;
    });
  };

  const handleSetActivityTags = async (activityId, tags) => {
    if (lockedActivities[activityId]) {
      setError("กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนแก้ไขแท็ก");
      return false;
    }
    const cleanTags = Array.isArray(tags)
      ? [...new Set(tags.map((t) => String(t || "").trim()).filter(Boolean))].slice(0, 20)
      : [];
    setActivityTagMap?.((previous) => {
      const next = { ...previous };
      if (cleanTags.length > 0) next[activityId] = cleanTags;
      else delete next[activityId];
      return next;
    });
    try {
      await setActivityTags?.(activityId, cleanTags);
      return true;
    } catch (error) {
      setError(`บันทึกแท็กไม่สำเร็จ: ${error.message}`);
      fetchActivityTagMap?.().then(setActivityTagMap).catch(() => {});
      return false;
    }
  };

  return {
    handleToggleLock,
    handleAssignCategory,
    handleSetActivitySheets,
    handleSetActivityTags,
    handleCreateCategory,
    handleUpdateCategoryColor,
    handleDeleteCategory
  };
}
