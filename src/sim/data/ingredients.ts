import type { IngredientDef, IngredientId } from '../types';

export const INGREDIENTS: readonly IngredientDef[] = [
  { id: 'coffee_beans', icon: '🫘', unitPrice: 300, packSize: 500, lowStock: 100 },
  { id: 'milk', icon: '🥛', unitPrice: 40, packSize: 1000, lowStock: 300 },
  { id: 'sugar', icon: '🧂', unitPrice: 25, packSize: 1000, lowStock: 100 },
  { id: 'cacao', icon: '🍫', unitPrice: 400, packSize: 200, lowStock: 30 },
  { id: 'tea', icon: '🍵', unitPrice: 500, packSize: 100, lowStock: 20 },
  { id: 'pearls', icon: '⚫', unitPrice: 80, packSize: 1000, lowStock: 150 },
  { id: 'lemon', icon: '🍋', unitPrice: 3000, packSize: 10, lowStock: 3 },
  { id: 'orange', icon: '🍊', unitPrice: 5000, packSize: 12, lowStock: 6 },
  { id: 'flour', icon: '🌾', unitPrice: 30, packSize: 1000, lowStock: 150 },
  { id: 'butter', icon: '🧈', unitPrice: 250, packSize: 250, lowStock: 60 },
  { id: 'ice', icon: '🧊', unitPrice: 3, packSize: 5000, lowStock: 600 },
  { id: 'cup', icon: '🥤', unitPrice: 1500, packSize: 50, lowStock: 10 },
];

const BY_ID = new Map<IngredientId, IngredientDef>(INGREDIENTS.map((i) => [i.id, i]));

export function getIngredient(id: IngredientId): IngredientDef {
  const def = BY_ID.get(id);
  if (!def) throw new Error(`Unknown ingredient: ${id}`);
  return def;
}

export function isIngredientId(id: string): id is IngredientId {
  return BY_ID.has(id as IngredientId);
}
