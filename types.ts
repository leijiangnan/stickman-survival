
export interface Vector {
  x: number;
  y: number;
}

export interface Entity {
  id: string;
  pos: Vector;
  vel: Vector;
  width: number;
  height: number;
  color: string;
}

export interface Player extends Entity {
  isGrounded: boolean;
  facingRight: boolean;
  hp: number;
  maxHp: number;
  isShooting: boolean;
  shootTimer: number;
  laserTimer: number; // Cooldown for laser
  walkFrame: number;
  laserLevel: number; // 1 = Single, 2 = Double
}

export interface Bullet extends Entity {
  damage: number;
  lifeTime: number;
  isEnemy: boolean; // True if fired by an enemy/boss
  isBomb?: boolean; // New: True if it is a gravity-affected bomb
}

export interface Laser {
  id: string;
  y: number;
  startX: number;
  endX: number;
  height: number;
  color: string;
  lifeTime: number;
  maxLifeTime: number;
}

export interface Enemy extends Entity {
  hp: number;
  maxHp: number;
  damage: number;
  hitEffectTimer: number; // For flashing white when hit
  walkFrame: number;
  isBoss: boolean;
  isFlying?: boolean; // New: True if flying enemy
  isTeleporter?: boolean; // New: True if teleporting enemy
  isTank?: boolean; // New: True if tank enemy
  shootTimer: number;
  teleportTimer?: number; // Timer for next teleport
}

export interface EnergyBlock extends Entity {
  lifeTime: number;
  bobOffset: number; // For floating animation
}

export interface Particle extends Entity {
  lifeTime: number;
  maxLifeTime: number;
  alpha: number;
}

export enum GameState {
  MENU,
  PLAYING,
  GAME_OVER
}
