/** Gespeichert wird in kg und Metern, umgerechnet nur für die Anzeige. */

export const KG_PER_LB = 0.45359237;

export const kgToLb = (kg: number): number => kg / KG_PER_LB;
export const lbToKg = (lb: number): number => lb * KG_PER_LB;
