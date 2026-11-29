import type {
  Rect,
  RoomNotebookInteractableId,
  RoomNotebookRoomId,
} from '../types/game';

// 8 Room Reminder Notebooks (every room in the house, including left nightstand in Master Bedroom)
export const ROOM_NOTEBOOK_META: Record<
  RoomNotebookRoomId,
  {
    roomId: RoomNotebookRoomId;
    interactableId: RoomNotebookInteractableId;
    label: string;
    shortLabel: string;
    furnitureHint: string;
    accentColor: string;
  }
> = {
  bedroom: {
    roomId: 'bedroom',
    interactableId: 'notebook_bedroom',
    label: 'ห้องนอน',
    shortLabel: 'ห้องนอน',
    furnitureHint: 'โต๊ะข้างเตียงฝั่งซ้าย',
    accentColor: '#8B5A2B',
  },
  living: {
    roomId: 'living',
    interactableId: 'notebook_living',
    label: 'ห้องนั่งเล่น',
    shortLabel: 'นั่งเล่น',
    furnitureHint: 'โต๊ะข้างโซฟา',
    accentColor: '#D97736',
  },
  office: {
    roomId: 'office',
    interactableId: 'notebook_office',
    label: 'ห้องทำงาน',
    shortLabel: 'ทำงาน',
    furnitureHint: 'ตู้คอนโซลวอลนัตฝั่งซ้าย',
    accentColor: '#2563EB',
  },
  kitchen: {
    roomId: 'kitchen',
    interactableId: 'notebook_kitchen',
    label: 'ห้องครัว',
    shortLabel: 'ครัว',
    furnitureHint: 'เคาน์เตอร์ครัวด้านบนซ้าย',
    accentColor: '#3D8B63',
  },
  bathroom: {
    roomId: 'bathroom',
    interactableId: 'notebook_bathroom',
    label: 'ห้องน้ำ',
    shortLabel: 'ห้องน้ำ',
    furnitureHint: 'ตู้ผ้าเช็ดตัวโซนแห้ง',
    accentColor: '#0891B2',
  },
  entryway: {
    roomId: 'entryway',
    interactableId: 'notebook_entryway',
    label: 'โถงทางเข้า',
    shortLabel: 'โถง',
    furnitureHint: 'โต๊ะคอนโซลหน้ากระจก',
    accentColor: '#BE123C',
  },
  garage: {
    roomId: 'garage',
    interactableId: 'notebook_garage',
    label: 'โรงจอดรถ',
    shortLabel: 'โรงรถ',
    furnitureHint: 'โต๊ะช่างไม้',
    accentColor: '#475569',
  },
  gym: {
    roomId: 'gym',
    interactableId: 'notebook_gym',
    label: 'ห้องยิม',
    shortLabel: 'ยิม',
    furnitureHint: 'ตู้ผ้าขนหนูข้างตู้น้ำดื่ม',
    accentColor: '#EA580C',
  },
};

export const ROOM_NOTEBOOK_IDS: RoomNotebookRoomId[] = [
  'bedroom',
  'living',
  'office',
  'kitchen',
  'bathroom',
  'entryway',
  'garage',
  'gym',
];

export function createRoomNotebookRects(
  tile: number,
  coreOffsetX: number
): Record<RoomNotebookRoomId, Rect> {
  return {
    bedroom: {
      x: Math.round(1.85 * tile) + 14,
      y: Math.round(2.0 * tile) + 10,
      w: 17,
      h: 13,
    },
    living: {
      x: Math.round(1.15 * tile) + coreOffsetX + 5,
      y: Math.round(4.68 * tile) + 5,
      w: 17,
      h: 13,
    },
    office: {
      x: Math.round(11.15 * tile) + coreOffsetX + 5,
      y: Math.round(3.45 * tile) + 40,
      w: 17,
      h: 13,
    },
    kitchen: {
      x: Math.round(2.55 * tile + coreOffsetX) + 4,
      y: Math.round(13.9 * tile) + 11,
      w: 17,
      h: 13,
    },
    bathroom: {
      x: Math.round(7.55 * tile) + 5,
      y: Math.round(19.95 * tile) - 6,
      w: 17,
      h: 13,
    },
    entryway: {
      x: Math.round(5.55 * tile + coreOffsetX) + 35,
      y: Math.round(23.95 * tile) + 7,
      w: 17,
      h: 13,
    },
    garage: {
      x: Math.round(22.3 * tile) + 49,
      y: Math.round(22.0 * tile) + 6,
      w: 17,
      h: 13,
    },
    gym: {
      x: Math.round(30.35 * tile) + 25,
      y: Math.round(14.05 * tile) - 6,
      w: 17,
      h: 13,
    },
  };
}

export const ROOM_NOTEBOOK_INTERACTABLE_TO_ROOM: Record<
  RoomNotebookInteractableId,
  RoomNotebookRoomId
> = {
  notebook_bedroom: 'bedroom',
  notebook_living: 'living',
  notebook_office: 'office',
  notebook_kitchen: 'kitchen',
  notebook_bathroom: 'bathroom',
  notebook_entryway: 'entryway',
  notebook_garage: 'garage',
  notebook_gym: 'gym',
};

export function isRoomNotebookInteractableId(
  id: string | null | undefined
): id is RoomNotebookInteractableId {
  return Boolean(id && id in ROOM_NOTEBOOK_INTERACTABLE_TO_ROOM);
}
