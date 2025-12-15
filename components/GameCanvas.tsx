
import React, { useEffect, useRef, useState, useCallback } from 'react';
import { GameState, Player, Bullet, Enemy, Particle, Vector, Laser, EnergyBlock } from '../types';
import { 
  GRAVITY, FRICTION, MOVE_SPEED, MAX_SPEED, JUMP_FORCE, 
  BULLET_SPEED, FLOOR_Y, CANVAS_WIDTH, CANVAS_HEIGHT, COLORS 
} from '../constants';

// Helper for unique IDs
const generateId = () => Math.random().toString(36).substr(2, 9);

const LASER_COOLDOWN = 300; // 5 seconds at 60fps
const ENERGY_TO_LEVEL_UP = 5; // Collect 5 blocks to get double laser
const BOSS_SPAWN_INTERVAL = 600; // 10 seconds at 60fps

const GameCanvas: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [gameState, setGameState] = useState<GameState>(GameState.MENU);
  const [score, setScore] = useState(0);
  
  // Mutable Game State (using refs for performance in game loop)
  const playerRef = useRef<Player>({
    id: 'player',
    pos: { x: CANVAS_WIDTH / 2, y: FLOOR_Y - 60 },
    vel: { x: 0, y: 0 },
    width: 30,
    height: 60,
    color: COLORS.player,
    isGrounded: false,
    facingRight: true,
    hp: 100,
    maxHp: 100,
    isShooting: false,
    shootTimer: 0,
    laserTimer: 0,
    walkFrame: 0,
    laserLevel: 1
  });

  const bulletsRef = useRef<Bullet[]>([]);
  const lasersRef = useRef<Laser[]>([]);
  const enemiesRef = useRef<Enemy[]>([]);
  const energyBlocksRef = useRef<EnergyBlock[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const keysPressed = useRef<{ [key: string]: boolean }>({});
  const frameCount = useRef(0);
  const spawnRate = useRef(100);
  const difficultyMultiplier = useRef(1);
  const requestRef = useRef<number>();

  // --- Initialization ---
  const initGame = () => {
    playerRef.current = {
      id: 'player',
      pos: { x: CANVAS_WIDTH / 2, y: FLOOR_Y - 60 },
      vel: { x: 0, y: 0 },
      width: 30,
      height: 60,
      color: COLORS.player,
      isGrounded: false,
      facingRight: true,
      hp: 100,
      maxHp: 100,
      isShooting: false,
      shootTimer: 0,
      laserTimer: 0,
      walkFrame: 0,
      laserLevel: 1
    };
    // Reset energy count property
    (playerRef.current as any).energyCount = 0;

    bulletsRef.current = [];
    lasersRef.current = [];
    enemiesRef.current = [];
    energyBlocksRef.current = [];
    particlesRef.current = [];
    frameCount.current = 0;
    spawnRate.current = 100;
    difficultyMultiplier.current = 1;
    setScore(0);
    setGameState(GameState.PLAYING);
  };

  const handleQuit = () => {
    setGameState(GameState.MENU);
  };

  // --- Input Handling ---
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      keysPressed.current[e.code] = true;
      // Quick restart
      if (e.code === 'Enter' && gameState !== GameState.PLAYING) {
        initGame();
      }
      // Quit Game
      if (e.code === 'Escape' && gameState === GameState.PLAYING) {
        handleQuit();
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      keysPressed.current[e.code] = false;
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [gameState]);

  // --- Game Mechanics ---

  const shootBullet = () => {
    const p = playerRef.current;
    const direction = p.facingRight ? 1 : -1;
    
    // Recoil effect
    p.vel.x -= direction * 5;

    bulletsRef.current.push({
      id: generateId(),
      pos: { x: p.pos.x + (p.facingRight ? p.width : -20), y: p.pos.y + 15 }, // Shoot from "gun" height
      vel: { x: BULLET_SPEED * direction * 0.8, y: (Math.random() - 0.5) },
      width: 50, // BIGGER Missile Length
      height: 20, // BIGGER Missile Thickness
      color: '#4b5563',
      damage: 50, // Direct hit damage (also triggers explosion)
      lifeTime: 100,
      isEnemy: false,
      isBomb: false
    });
  };

  const shootEnemyBullet = (e: Enemy) => {
      const p = playerRef.current;
      
      let centerX, centerY;
      if (e.isTank) {
          // Shoot from Tank Barrel
          const dir = p.pos.x > e.pos.x ? 1 : -1;
          centerX = e.pos.x + e.width/2 + (dir * 30);
          centerY = e.pos.y + 10; // Turret height
      } else {
          centerX = e.pos.x + e.width / 2;
          centerY = e.pos.y + e.height / 2;
      }
      
      // Normal Enemy projectile
      const targetX = p.pos.x + p.width / 2;
      const targetY = p.pos.y + p.height / 2;
      const angle = Math.atan2(targetY - centerY, targetX - centerX);
      const speed = e.isTank ? 10 : 8; // Tank shells are faster

      bulletsRef.current.push({
          id: generateId(),
          pos: { x: centerX, y: centerY },
          vel: { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed },
          width: e.isTank ? 25 : 20,
          height: e.isTank ? 12 : 20,
          color: e.isTank ? '#3f6212' : '#7c2d12', // Tank shells are olive
          damage: e.isTank ? 30 : 20,
          lifeTime: 150,
          isEnemy: true,
          isBomb: false
      });
  };

  const dropBomb = (e: Enemy) => {
    const centerX = e.pos.x + e.width / 2;
    const centerY = e.pos.y + e.height; // Drop from feet
    
    bulletsRef.current.push({
        id: generateId(),
        pos: { x: centerX - 10, y: centerY },
        vel: { x: 0, y: 2 }, // Initial downward velocity
        width: 20,
        height: 20,
        color: '#000000', // Black bomb
        damage: 30,
        lifeTime: 200,
        isEnemy: true,
        isBomb: true
    });
  };

  const createExplosion = (x: number, y: number, isBig: boolean = true) => {
    const EXPLOSION_RADIUS = isBig ? 200 : 100;
    const EXPLOSION_DAMAGE = isBig ? 100 : 40;

    // Visuals
    createHitParticles(x, y, '#ef4444', isBig ? 40 : 20); // Fire
    createHitParticles(x, y, '#f59e0b', isBig ? 30 : 15); // Orange center
    createHitParticles(x, y, '#71717a', isBig ? 20 : 10); // Smoke

    // Shockwave particle
    particlesRef.current.push({
        id: generateId(),
        pos: { x: x - (isBig ? 50 : 25), y: y - (isBig ? 50 : 25) },
        vel: { x: 0, y: 0 },
        width: isBig ? 100 : 50,
        height: isBig ? 100 : 50,
        color: '#ffffff',
        lifeTime: 10,
        maxLifeTime: 10,
        alpha: 0.8
    });

    // AoE Logic
    if (isBig) {
        // Player Missile Explosion
        enemiesRef.current.forEach(e => {
            const centerX = e.pos.x + e.width / 2;
            const centerY = e.pos.y + e.height / 2;
            const dx = centerX - x;
            const dy = centerY - y;
            const distance = Math.sqrt(dx * dx + dy * dy);

            if (distance < EXPLOSION_RADIUS) {
                e.hp -= EXPLOSION_DAMAGE;
                e.hitEffectTimer = 10;
                const angle = Math.atan2(dy, dx);
                
                if (e.isBoss || e.isTank) {
                    // Heavy units barely move and definitely don't fly up
                    e.vel.x += Math.cos(angle) * 1; 
                } else {
                    // Small units get blasted away
                    const knockbackForce = 25;
                    e.vel.x = Math.cos(angle) * knockbackForce;
                    e.vel.y = Math.sin(angle) * knockbackForce - 5;
                }

                if (e.hp <= 0) {
                    setScore(s => s + (e.isBoss ? 1000 : (e.isTank ? 300 : 150)));
                    spawnEnergyBlock(e.pos.x, e.pos.y);
                    createHitParticles(e.pos.x + e.width/2, e.pos.y + e.height/2, COLORS.enemy, 15);
                }
            }
        });
    } else {
        // Bomb Explosion checking player
        const p = playerRef.current;
        const pCenterX = p.pos.x + p.width / 2;
        const pCenterY = p.pos.y + p.height / 2;
        const dx = pCenterX - x;
        const dy = pCenterY - y;
        const distance = Math.sqrt(dx * dx + dy * dy);
        
        if (distance < EXPLOSION_RADIUS) {
             p.hp -= EXPLOSION_DAMAGE;
             createHitParticles(p.pos.x, p.pos.y, '#ef4444', 10);
             // Knockback
             const angle = Math.atan2(dy, dx);
             p.vel.x += Math.cos(angle) * 10;
             p.vel.y += Math.sin(angle) * 10;
             if (p.hp <= 0) setGameState(GameState.GAME_OVER);
        }
    }
  };

  const shootLaser = () => {
    const p = playerRef.current;
    const direction = p.facingRight ? 1 : -1;
    const gunY = p.pos.y + 25;
    const startX = p.pos.x + (p.facingRight ? p.width : 0);
    const endX = p.facingRight ? CANVAS_WIDTH : 0;
    const laserHeight = 10;

    // Massive Recoil
    p.vel.x -= direction * 15;

    // Helper to fire a single beam
    const fireBeam = (yOffset: number, color: string) => {
        const beamY = gunY + yOffset;
        
        // Visual Laser Beam
        lasersRef.current.push({
            id: generateId(),
            startX,
            endX,
            y: beamY - laserHeight / 2,
            height: laserHeight,
            color: color, // Cyan-500
            lifeTime: 20,
            maxLifeTime: 20
        });

        // Instant Hit Detection
        enemiesRef.current.forEach(e => {
            const enemyTop = e.pos.y;
            const enemyBottom = e.pos.y + e.height;
            const laserTop = beamY - laserHeight * 2;
            const laserBottom = beamY + laserHeight * 2;

            if (enemyBottom > laserTop && enemyTop < laserBottom) {
                const isHit = p.facingRight ? (e.pos.x > p.pos.x) : (e.pos.x < p.pos.x);
                if (isHit) {
                    e.hitEffectTimer = 10;
                    
                    if (e.isBoss || e.isTank) {
                        // Boss and Tanks take heavy damage but aren't one-shot
                        e.hp -= 300; // Significant damage
                        e.vel.x = direction * 1; // Slight knockback for heavy units
                        createHitParticles(e.pos.x + e.width/2, e.pos.y + e.height/2, color, 5);
                    } else {
                        // Instant kill for normal mobs
                        e.hp = 0; 
                        e.vel.x = direction * 20;
                        setScore(s => s + 200);
                        createHitParticles(e.pos.x + e.width/2, e.pos.y + e.height/2, color, 15);
                        spawnEnergyBlock(e.pos.x, e.pos.y);
                    }
                    createHitParticles(e.pos.x + e.width/2, e.pos.y + e.height/2, '#ffffff', 10);
                }
            }
        });
    };

    // Fire based on level
    if (p.laserLevel === 1) {
        fireBeam(0, '#06b6d4');
    } else {
        // Double Laser
        fireBeam(-15, '#06b6d4'); // Upper beam
        fireBeam(15, '#a855f7');  // Lower beam (Purple for upgraded feel)
    }

    // Muzzle flash particles
    for(let i=0; i<10; i++) {
        particlesRef.current.push({
            id: generateId(),
            pos: { x: startX, y: gunY },
            vel: { x: direction * (5 + Math.random() * 10), y: (Math.random() - 0.5) * 10 },
            width: 2,
            height: 2,
            color: '#22d3ee',
            lifeTime: 20,
            maxLifeTime: 20,
            alpha: 1
        });
    }
  };

  const spawnEnergyBlock = (x: number, y: number) => {
      energyBlocksRef.current.push({
          id: generateId(),
          pos: { x, y },
          vel: { x: (Math.random() - 0.5) * 4, y: -5 }, // Pop up then fall
          width: 15,
          height: 15,
          color: COLORS.energy,
          lifeTime: 600, // 10 seconds
          bobOffset: Math.random() * 100
      });
  };

  const spawnEnemy = () => {
    const rand = Math.random();
    let isFlying = false;
    let isTeleporter = false;
    let isTank = false;

    // 20% Teleporter, 30% Flying, 15% Tank, 35% Normal
    if (rand < 0.2) isTeleporter = true;
    else if (rand < 0.5) isFlying = true;
    else if (rand < 0.65) isTank = true;

    const isLeft = Math.random() > 0.5;
    const startX = isLeft ? -50 : CANVAS_WIDTH + 50;
    
    // Increase difficulty over time
    const hp = 40 + (difficultyMultiplier.current * 10);
    const speedBase = isFlying ? 2.0 : (0.2 + Math.random() * 0.4); 
    const speed = speedBase * (1 + difficultyMultiplier.current * 0.05);

    // Flying enemies spawn high up, Teleporters/Normal/Tank spawn on ground
    const startY = isFlying ? (100 + Math.random() * 200) : FLOOR_Y - (isTank ? 50 : 60);

    let enemyColor = COLORS.enemy;
    if (isFlying) enemyColor = '#a3e635'; // Lime
    if (isTeleporter) enemyColor = '#a855f7'; // Purple
    if (isTank) enemyColor = '#16a34a'; // Green Tank

    enemiesRef.current.push({
      id: generateId(),
      pos: { x: startX, y: startY },
      vel: { x: isLeft ? speed : -speed, y: 0 },
      width: isTank ? 80 : 30, // Tanks are wide
      height: isTank ? 50 : 60, // Tanks are short
      color: enemyColor,
      hp: isTank ? hp * 5 : (isFlying ? hp * 0.6 : hp), // Tanks have high HP
      maxHp: isTank ? hp * 5 : (isFlying ? hp * 0.6 : hp),
      damage: 10,
      hitEffectTimer: 0,
      walkFrame: 0,
      isBoss: false,
      isFlying: isFlying,
      isTeleporter: isTeleporter,
      isTank: isTank,
      shootTimer: Math.random() * 100, 
      teleportTimer: 120 + Math.random() * 100 
    });
  };

  const spawnBoss = () => {
      const isLeft = Math.random() > 0.5;
      const startX = isLeft ? -100 : CANVAS_WIDTH + 100;
      
      const hp = 2000 + (difficultyMultiplier.current * 500);

      enemiesRef.current.push({
          id: generateId(),
          pos: { x: startX, y: FLOOR_Y - 180 }, // Taller
          vel: { x: isLeft ? 1 : -1, y: 0 },
          width: 80, // Wider
          height: 180, // Taller
          color: '#ff0000', // Red
          hp: hp,
          maxHp: hp,
          damage: 40,
          hitEffectTimer: 0,
          walkFrame: 0,
          isBoss: true,
          isFlying: false,
          shootTimer: 100 // Initial delay
      });
  };

  const createHitParticles = (x: number, y: number, color: string, count: number) => {
    for (let i = 0; i < count; i++) {
      particlesRef.current.push({
        id: generateId(),
        pos: { x, y },
        vel: { x: (Math.random() - 0.5) * 12, y: (Math.random() - 0.5) * 12 },
        width: 3 + Math.random() * 3,
        height: 3 + Math.random() * 3,
        color: color,
        lifeTime: 20 + Math.random() * 20,
        maxLifeTime: 40,
        alpha: 1
      });
    }
  };

  const update = () => {
    if (gameState !== GameState.PLAYING) return;

    frameCount.current++;
    const p = playerRef.current;

    // Difficulty scaling
    if (frameCount.current % 600 === 0) {
        difficultyMultiplier.current += 0.2;
        spawnRate.current = Math.max(20, spawnRate.current - 5);
    }

    // Spawning
    if (frameCount.current % Math.floor(spawnRate.current) === 0) {
      spawnEnemy();
    }

    // Boss Spawning
    if (frameCount.current % BOSS_SPAWN_INTERVAL === 0 && frameCount.current > 0) {
        spawnBoss();
    }

    // Player Movement
    if (keysPressed.current['KeyA'] || keysPressed.current['ArrowLeft']) {
      p.vel.x -= MOVE_SPEED;
      p.facingRight = false;
      p.walkFrame++;
    }
    if (keysPressed.current['KeyD'] || keysPressed.current['ArrowRight']) {
      p.vel.x += MOVE_SPEED;
      p.facingRight = true;
      p.walkFrame++;
    }

    // Friction
    p.vel.x *= FRICTION;

    // Cap Speed
    if (p.vel.x > MAX_SPEED) p.vel.x = MAX_SPEED;
    if (p.vel.x < -MAX_SPEED) p.vel.x = -MAX_SPEED;
    if (Math.abs(p.vel.x) < 0.1) {
        p.vel.x = 0;
        p.walkFrame = 0; 
    }

    // Jump
    if ((keysPressed.current['Space'] || keysPressed.current['ArrowUp'] || keysPressed.current['KeyW']) && p.isGrounded) {
      p.vel.y = JUMP_FORCE;
      p.isGrounded = false;
    }

    // Shooting (Missile - Key J)
    if (p.shootTimer > 0) p.shootTimer--;
    if (keysPressed.current['KeyJ'] && p.shootTimer <= 0) {
        shootBullet();
        p.shootTimer = 45; // Increased Cooldown for heavy missiles
    }

    // Shooting (Laser - Key K)
    if (p.laserTimer > 0) p.laserTimer--;
    if (keysPressed.current['KeyK'] && p.laserTimer <= 0) {
        shootLaser();
        p.laserTimer = LASER_COOLDOWN; 
    }

    // Gravity
    p.vel.y += GRAVITY;
    p.pos.x += p.vel.x;
    p.pos.y += p.vel.y;

    // Floor Collision
    if (p.pos.y > FLOOR_Y - p.height) {
      p.pos.y = FLOOR_Y - p.height;
      p.vel.y = 0;
      p.isGrounded = true;
    }

    // Wall Collision
    if (p.pos.x < 0) p.pos.x = 0;
    if (p.pos.x > CANVAS_WIDTH - p.width) p.pos.x = CANVAS_WIDTH - p.width;

    // Update Bullets (Missiles, Boss Orbs, Bombs)
    bulletsRef.current.forEach(b => {
      // Apply gravity only to Bombs
      if (b.isBomb) {
          b.vel.y += GRAVITY * 0.5;
          b.pos.x += b.vel.x;
          b.pos.y += b.vel.y;
          
          // Bomb floor collision
          if (b.pos.y > FLOOR_Y - b.height) {
              b.lifeTime = 0;
              createExplosion(b.pos.x + b.width/2, FLOOR_Y, false); // Small explosion on ground
          }
      } else {
          // Normal bullets fly straight
          b.pos.x += b.vel.x;
          b.pos.y += b.vel.y;
      }
      
      b.lifeTime--;

      // Trails
      if (frameCount.current % 2 === 0 && !b.isBomb) {
          particlesRef.current.push({
            id: generateId(),
            pos: { x: b.pos.x + (b.vel.x > 0 ? 0 : b.width), y: b.pos.y + b.height / 2 },
            vel: { x: -b.vel.x * 0.1, y: (Math.random() - 0.5) * 2 },
            width: b.isEnemy ? 8 : 6,
            height: b.isEnemy ? 8 : 6,
            color: b.isEnemy ? '#ef4444' : (Math.random() > 0.5 ? '#9ca3af' : '#d1d5db'),
            lifeTime: 20,
            maxLifeTime: 20,
            alpha: 0.6
          });
      }
      // Bomb fuse sparks
      if (b.isBomb && frameCount.current % 5 === 0) {
           particlesRef.current.push({
            id: generateId(),
            pos: { x: b.pos.x + b.width/2, y: b.pos.y },
            vel: { x: (Math.random()-0.5)*2, y: -2 },
            width: 4,
            height: 4,
            color: '#fbbf24', // yellow spark
            lifeTime: 10,
            maxLifeTime: 10,
            alpha: 1
          });
      }
    });
    bulletsRef.current = bulletsRef.current.filter(b => b.lifeTime > 0);

    // Update Lasers (Visuals)
    lasersRef.current.forEach(l => {
        l.lifeTime--;
    });
    lasersRef.current = lasersRef.current.filter(l => l.lifeTime > 0);

    // Update Energy Blocks
    energyBlocksRef.current.forEach(eb => {
        // Physics
        eb.vel.y += GRAVITY;
        eb.pos.x += eb.vel.x;
        eb.pos.y += eb.vel.y;
        
        // Friction
        eb.vel.x *= 0.9;

        // Floor Collision with bounce
        if (eb.pos.y > FLOOR_Y - eb.height) {
            eb.pos.y = FLOOR_Y - eb.height;
            eb.vel.y = -eb.vel.y * 0.5; // Bounce
        }

        eb.lifeTime--;

        // Collection by player
        if (
            p.pos.x < eb.pos.x + eb.width &&
            p.pos.x + p.width > eb.pos.x &&
            p.pos.y < eb.pos.y + eb.height &&
            p.pos.y + p.height > eb.pos.y
        ) {
            eb.lifeTime = 0; // Collected
            
            // Effect 1: Reduce Cooldown
            p.laserTimer = Math.max(0, p.laserTimer - 100); // Reduce cooldown
        }
    });
    
    // Filter collected blocks & Logic for Level Up
    const collectedBlocks = energyBlocksRef.current.filter(eb => eb.lifeTime === 0);
    if (collectedBlocks.length > 0) {
        const playerAny = p as any;
        if (!playerAny.energyCount) playerAny.energyCount = 0;
        
        collectedBlocks.forEach(() => {
            playerAny.energyCount++;
            createHitParticles(p.pos.x, p.pos.y, COLORS.energy, 5); 
        });

        if (playerAny.energyCount >= ENERGY_TO_LEVEL_UP && p.laserLevel === 1) {
            p.laserLevel = 2;
            createHitParticles(p.pos.x, p.pos.y, '#a855f7', 30); // Upgrade explosion
        }
    }
    
    energyBlocksRef.current = energyBlocksRef.current.filter(eb => eb.lifeTime > 0);

    // Update Enemies
    enemiesRef.current.forEach(e => {
      if (e.isBoss) {
          // Boss AI: Move towards player but keep distance
          const dist = Math.abs(e.pos.x - p.pos.x);
          const desiredDist = 300;
          
          if (dist > desiredDist) {
              // Too far, move closer
               if (e.pos.x < p.pos.x) e.vel.x += 0.05;
               else e.vel.x -= 0.05;
          } else if (dist < desiredDist - 50) {
              // Too close, back away slowly
               if (e.pos.x < p.pos.x) e.vel.x -= 0.02;
               else e.vel.x += 0.02;
          } else {
              // Just right, friction
              e.vel.x *= 0.9;
          }

          // Boss Shooting
          e.shootTimer--;
          if (e.shootTimer <= 0) {
              shootEnemyBullet(e);
              e.shootTimer = 120; // 2 seconds cooldown
          }
      } else if (e.isFlying) {
          // Flying Enemy AI
          // Fly back and forth across screen, or follow player X
          const targetX = p.pos.x;
          // Simple hover movement: Try to stay above player but drift
          if (e.pos.x < targetX - 50) e.vel.x += 0.05;
          else if (e.pos.x > targetX + 50) e.vel.x -= 0.05;
          
          // Cap speed for flyers
          if(e.vel.x > 3) e.vel.x = 3;
          if(e.vel.x < -3) e.vel.x = -3;

          // Drop Bomb Logic
          e.shootTimer--;
          // If close to player horizontally, drop bomb
          if (Math.abs(e.pos.x - p.pos.x) < 50 && e.shootTimer <= 0) {
              dropBomb(e);
              e.shootTimer = 180; // 3 seconds cooldown
          }
      } else if (e.isTeleporter) {
          // Teleporter AI
          if (e.teleportTimer && e.teleportTimer > 0) {
              e.teleportTimer--;
              
              // Move very slowly / erratically while waiting
              if (e.pos.x < p.pos.x) e.vel.x += 0.01;
              else e.vel.x -= 0.01;
          } else {
              // TELEPORT!
              const oldX = e.pos.x;
              const oldY = e.pos.y;
              createHitParticles(oldX + e.width/2, oldY + e.height/2, e.color, 15); // Poof old pos

              // Find new position (Randomly left or right of player)
              const offset = (Math.random() > 0.5 ? 1 : -1) * (100 + Math.random() * 200);
              let newX = p.pos.x + offset;
              
              // Clamp
              if (newX < 0) newX = 20;
              if (newX > CANVAS_WIDTH - e.width) newX = CANVAS_WIDTH - e.width - 20;
              
              e.pos.x = newX;
              e.vel.x = 0; // Stop momentarilly
              e.teleportTimer = 180; // Reset timer (3 seconds)

              createHitParticles(e.pos.x + e.width/2, e.pos.y + e.height/2, e.color, 15); // Poof new pos
          }
      } else if (e.isTank) {
          // Tank AI: Move slowly towards player, stop to shoot
          const dist = Math.abs(e.pos.x - p.pos.x);
          
          if (dist > 400) {
              if (e.pos.x < p.pos.x) e.vel.x += 0.02;
              else e.vel.x -= 0.02;
          } else {
              // In range, slow down
              e.vel.x *= 0.8;
          }

          e.shootTimer--;
          if (e.shootTimer <= 0 && dist < 600) {
              shootEnemyBullet(e);
              e.shootTimer = 150; // 2.5s cooldown
          }
      } else {
          // Normal Zombie AI
          if (e.pos.x < p.pos.x) e.vel.x += 0.02;
          else e.vel.x -= 0.02;
      }
      
      // Cap enemy speed
      let maxSpeed = 0.8 + difficultyMultiplier.current * 0.1;
      if (e.isBoss) maxSpeed = 1.5;
      if (e.isFlying) maxSpeed = 3;
      if (e.isTank) maxSpeed = 0.5; // Very slow

      if (!e.isFlying) { // Friction only for ground units mostly
         if(e.vel.x > maxSpeed) e.vel.x = maxSpeed;
         if(e.vel.x < -maxSpeed) e.vel.x = -maxSpeed;
      }

      // Physics (Gravity & Floor) for Enemies
      if (!e.isFlying) {
          e.vel.y += GRAVITY;
          
          // Floor Collision
          if (e.pos.y + e.height > FLOOR_Y) {
              e.pos.y = FLOOR_Y - e.height;
              e.vel.y = 0;
          }
      }

      e.pos.x += e.vel.x;
      e.pos.y += e.vel.y;
      e.walkFrame++;
      if (e.hitEffectTimer > 0) e.hitEffectTimer--;

      // Simple collision with player (Body Slam)
      if (
        p.pos.x < e.pos.x + e.width &&
        p.pos.x + p.width > e.pos.x &&
        p.pos.y < e.pos.y + e.height &&
        p.pos.y + p.height > e.pos.y
      ) {
        // Hit player
        p.hp -= 1;
        createHitParticles(p.pos.x + p.width/2, p.pos.y + p.height/2, COLORS.player, 2);
        
        // Knockback
        const direction = p.pos.x < e.pos.x ? -1 : 1;
        p.vel.x = direction * (e.isBoss ? 20 : 10); 
        p.vel.y = -5;

        if (p.hp <= 0) {
          setGameState(GameState.GAME_OVER);
        }
      }
    });

    // Bullet Handling
    bulletsRef.current.forEach((b) => {
      if (b.lifeTime <= 0) return;

      if (b.isEnemy) {
          // Check collision with player
          if (
              p.pos.x < b.pos.x + b.width &&
              p.pos.x + p.width > b.pos.x &&
              p.pos.y < b.pos.y + b.height &&
              p.pos.y + p.height > b.pos.y
          ) {
              if (b.isBomb) {
                  createExplosion(b.pos.x + b.width/2, b.pos.y + b.height/2, false);
                  b.lifeTime = 0;
              } else {
                  // Direct hit from projectile
                  p.hp -= b.damage;
                  b.lifeTime = 0;
                  createHitParticles(p.pos.x, p.pos.y, '#ef4444', 10);
                  p.vel.x += (b.vel.x > 0 ? 1 : -1) * 10;
                  if (p.hp <= 0) setGameState(GameState.GAME_OVER);
              }
          }
      } else {
          // Player Bullet hitting Enemies
          let hasHit = false;
          for (const e of enemiesRef.current) {
            if (
              b.pos.x < e.pos.x + e.width &&
              b.pos.x + b.width > e.pos.x &&
              b.pos.y < e.pos.y + e.height &&
              b.pos.y + b.height > e.pos.y
            ) {
                hasHit = true;
                break; 
            }
          }

          if (hasHit) {
              createExplosion(b.pos.x + b.width/2, b.pos.y + b.height/2);
              b.lifeTime = 0; 
          }
      }
    });

    // Cleanup dead enemies
    enemiesRef.current = enemiesRef.current.filter(e => e.hp > 0);

    // Update Particles
    particlesRef.current.forEach(pt => {
      pt.pos.x += pt.vel.x;
      pt.pos.y += pt.vel.y;
      
      // Shockwave expansion
      if (pt.width > 50) {
          pt.width += 5;
          pt.height += 5;
          pt.pos.x -= 2.5;
          pt.pos.y -= 2.5;
      } else {
          pt.vel.y += 0.2; // Gravity for normal particles
      }
      
      pt.lifeTime--;
      pt.alpha = pt.lifeTime / pt.maxLifeTime;
    });
    particlesRef.current = particlesRef.current.filter(pt => pt.lifeTime > 0);
  };

  // --- Drawing Helper (Tank) ---
  const drawTank = (ctx: CanvasRenderingContext2D, e: Enemy, playerX: number) => {
      const centerX = e.pos.x + e.width / 2;
      const centerY = e.pos.y + e.height / 2;
      
      // Tracks
      ctx.fillStyle = '#1f2937'; // gray-800
      ctx.fillRect(e.pos.x, e.pos.y + e.height - 15, e.width, 15);
      
      // Track details
      ctx.fillStyle = '#000';
      if (Math.floor(Date.now() / 100) % 2 === 0) { // Animating tracks
          for(let i=0; i<e.width; i+=10) {
              ctx.fillRect(e.pos.x + i, e.pos.y + e.height - 15, 5, 15);
          }
      } else {
          for(let i=5; i<e.width; i+=10) {
              ctx.fillRect(e.pos.x + i, e.pos.y + e.height - 15, 5, 15);
          }
      }

      // Hull
      ctx.fillStyle = e.color; // Green
      ctx.fillRect(e.pos.x + 5, e.pos.y + 15, e.width - 10, e.height - 25);
      
      // Turret
      ctx.fillStyle = '#14532d'; // Darker green
      ctx.beginPath();
      ctx.arc(centerX, e.pos.y + 15, 15, Math.PI, 0); // Semicircle
      ctx.fill();

      // Barrel
      const dir = playerX > e.pos.x ? 1 : -1;
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(centerX, e.pos.y + 10);
      ctx.lineTo(centerX + dir * 35, e.pos.y + 8); // Slightly angled up
      ctx.stroke();
  };

  // --- Drawing Helper (Stickman) ---
  const drawStickman = (ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, color: string, facingRight: boolean, walkFrame: number, isHoldingGun: boolean, isBoss: boolean = false, isFlying: boolean = false) => {
    const centerX = x + width / 2;
    const headRadius = isBoss ? width / 4 : width / 3; // Proportional head size
    const headY = y + headRadius;
    const neckY = headY + headRadius;
    const bodyLength = height * 0.4;
    const pelvisY = neckY + bodyLength;
    const shoulderY = neckY + (isBoss ? 20 : 5);
    const dir = facingRight ? 1 : -1;

    // 1. Start Path for Stick Figure Lines
    ctx.strokeStyle = color;
    ctx.lineWidth = isBoss ? 10 : 3; // Thicker lines for Boss
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    
    ctx.beginPath();

    // Head (Outline)
    ctx.moveTo(centerX + headRadius, headY);
    ctx.arc(centerX, headY, headRadius, 0, Math.PI * 2);

    // Body
    ctx.moveTo(centerX, neckY);
    ctx.lineTo(centerX, pelvisY);

    // Legs (Procedural Animation)
    const legLength = height * 0.3;
    const walkOffset = isFlying ? 5 : Math.sin(walkFrame * 0.2) * (width / 3);
    
    // Left Leg
    ctx.moveTo(centerX, pelvisY);
    ctx.lineTo(centerX - walkOffset - (facingRight && isFlying ? 10 : 0), pelvisY + legLength);
    if (!isFlying) ctx.lineTo(centerX - walkOffset - (facingRight ? -width/10 : width/10), pelvisY + legLength * 1.2); 

    // Right Leg
    ctx.moveTo(centerX, pelvisY);
    ctx.lineTo(centerX + walkOffset - (facingRight && isFlying ? 10 : 0), pelvisY + legLength);
    if (!isFlying) ctx.lineTo(centerX + walkOffset + (facingRight ? width/10 : -width/10), pelvisY + legLength * 1.2); 

    // Arms
    if (isHoldingGun) {
        const gunReach = width / 2;
        ctx.moveTo(centerX, shoulderY);
        ctx.lineTo(centerX + (dir * gunReach), shoulderY + 2);
        ctx.lineTo(centerX + (dir * (gunReach + 10)), shoulderY - 2); // Hand
    } else if (isBoss) {
        // Boss Arms - Reaching forward slightly
        ctx.moveTo(centerX, shoulderY);
        ctx.lineTo(centerX + (dir * width * 0.5), shoulderY + 15);
        
        // Other arm
        ctx.moveTo(centerX, shoulderY);
        ctx.lineTo(centerX + (dir * width * 0.5) - 10, shoulderY + 25);
    } else if (isFlying) {
         ctx.moveTo(centerX, shoulderY);
         ctx.lineTo(centerX, shoulderY + 15);
    } else {
        // Zombie Arms
        ctx.moveTo(centerX, shoulderY);
        ctx.lineTo(centerX - 15, shoulderY + 15);
        ctx.moveTo(centerX, shoulderY);
        ctx.lineTo(centerX + 15, shoulderY + 15);
    }
    
    // Wings (if flying)
    if (isFlying) {
        const wingY = neckY + 10;
        const wingFlap = Math.sin(walkFrame * 0.5) * 10;
        ctx.moveTo(centerX - 5, wingY);
        ctx.lineTo(centerX - 25, wingY - 15 + wingFlap);
        ctx.moveTo(centerX + 5, wingY);
        ctx.lineTo(centerX + 25, wingY - 15 + wingFlap);
    }

    // Draw the stick figure skeleton
    ctx.stroke(); 

    // 2. Draw Filled Accessories (Gun, Boss Weapon)
    
    if (isHoldingGun) {
        ctx.fillStyle = '#111827'; 
        ctx.fillRect(centerX + (dir * 5) - (dir > 0 ? 10 : 0), shoulderY - 15, 12, 8); 
        ctx.fillRect(centerX + (dir * 5), shoulderY - 18, dir * 45, 16); 
    }

    if (isBoss) {
        // Boss Weapon (Glowing Orb)
        ctx.fillStyle = '#ff0000';
        ctx.shadowColor = '#ef4444';
        ctx.shadowBlur = 15;
        ctx.beginPath();
        ctx.arc(centerX + (dir * width * 0.5), shoulderY + 20, 15, 0, Math.PI*2);
        ctx.fill();
        ctx.shadowBlur = 0;
    }
  };

  // --- Main Draw Loop ---
  const draw = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Clear Background
    ctx.fillStyle = COLORS.background;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // Draw Floor
    ctx.fillStyle = COLORS.floor;
    ctx.fillRect(0, FLOOR_Y, CANVAS_WIDTH, CANVAS_HEIGHT - FLOOR_Y);
    
    // Draw Floor Highlight line
    ctx.beginPath();
    ctx.moveTo(0, FLOOR_Y);
    ctx.lineTo(CANVAS_WIDTH, FLOOR_Y);
    ctx.strokeStyle = '#374151';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Draw Energy Blocks
    energyBlocksRef.current.forEach(eb => {
        const bob = Math.sin((frameCount.current + eb.bobOffset) * 0.1) * 3;
        ctx.fillStyle = eb.color;
        ctx.shadowColor = eb.color;
        ctx.shadowBlur = 10;
        ctx.fillRect(eb.pos.x, eb.pos.y + bob, eb.width, eb.height);
        ctx.shadowBlur = 0;
        
        // Inner detail
        ctx.fillStyle = '#fff';
        ctx.fillRect(eb.pos.x + 4, eb.pos.y + bob + 4, eb.width - 8, eb.height - 8);
    });

    // Draw Player
    const p = playerRef.current;
    if (gameState !== GameState.GAME_OVER || Math.floor(Date.now() / 100) % 2 === 0) {
        if(p.hp > 0) {
            drawStickman(ctx, p.pos.x, p.pos.y, p.width, p.height, p.color, p.facingRight, p.walkFrame, true);
            
            // Player Health Bar (Floating)
            const hpPercent = p.hp / p.maxHp;
            ctx.fillStyle = '#374151';
            ctx.fillRect(p.pos.x - 5, p.pos.y - 15, p.width + 10, 5);
            ctx.fillStyle = hpPercent > 0.5 ? '#22c55e' : '#ef4444';
            ctx.fillRect(p.pos.x - 5, p.pos.y - 15, (p.width + 10) * hpPercent, 5);
        }
    }

    // Draw Enemies
    enemiesRef.current.forEach(e => {
      const color = e.hitEffectTimer > 0 ? '#ffffff' : e.color; // Flash white on hit
      
      if (e.isTank) {
          drawTank(ctx, e, p.pos.x);
      } else {
          // Pass isBoss and isFlying to draw helper
          drawStickman(ctx, e.pos.x, e.pos.y, e.width, e.height, color, e.vel.x > 0, e.walkFrame, false, e.isBoss, e.isFlying);
      }
      
      // Enemy Health Bar
      const hpPercent = e.hp / e.maxHp;
      ctx.fillStyle = '#000';
      ctx.fillRect(e.pos.x - 5, e.pos.y - 20, e.width + 10, 6); // Thicker bar for readability
      ctx.fillStyle = e.isBoss ? '#dc2626' : (e.isFlying ? '#a3e635' : (e.isTeleporter ? '#a855f7' : (e.isTank ? '#16a34a' : '#ef4444'))); 
      ctx.fillRect(e.pos.x - 5, e.pos.y - 20, (e.width + 10) * hpPercent, 6);
      
      if (e.isBoss) {
          // Boss Label
          ctx.fillStyle = '#ff0000';
          ctx.font = 'bold 12px monospace';
          ctx.fillText("BOSS", e.pos.x + e.width/2 - 15, e.pos.y - 30);
      }
    });

    // Draw Bullets
    bulletsRef.current.forEach(b => {
        if (b.isEnemy) {
            if (b.isBomb) {
                // Draw Bomb
                ctx.fillStyle = '#000000';
                ctx.beginPath();
                ctx.arc(b.pos.x + b.width/2, b.pos.y + b.height/2, b.width/2, 0, Math.PI*2);
                ctx.fill();
                // Fuse
                ctx.strokeStyle = '#9ca3af';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(b.pos.x + b.width/2, b.pos.y);
                ctx.lineTo(b.pos.x + b.width/2 + 3, b.pos.y - 5);
                ctx.stroke();
            } else {
                // Draw Boss/Tank Projectile
                ctx.save();
                ctx.shadowColor = b.color;
                ctx.shadowBlur = 10;
                ctx.fillStyle = b.color;
                ctx.beginPath();
                
                if (b.width > 20) { // Tank shell shape (oblong)
                    ctx.ellipse(b.pos.x + b.width/2, b.pos.y + b.height/2, b.width/2, b.height/2, 0, 0, Math.PI*2);
                } else {
                    ctx.arc(b.pos.x + b.width/2, b.pos.y + b.height/2, b.width/2, 0, Math.PI*2);
                }
                
                ctx.fill();
                ctx.restore();
            }
        } else {
            // Draw Player Missile
            const dir = b.vel.x > 0 ? 1 : -1;
            
            // Draw Missile Body
            ctx.fillStyle = '#4b5563'; // Darker body
            ctx.fillRect(b.pos.x, b.pos.y, b.width, b.height);

            // Highlight line
            ctx.fillStyle = '#9ca3af';
            ctx.fillRect(b.pos.x, b.pos.y + 2, b.width, 4);

            // Draw Red Nose Cone
            ctx.fillStyle = '#dc2626';
            ctx.beginPath();
            if (dir > 0) {
                ctx.moveTo(b.pos.x + b.width, b.pos.y);
                ctx.lineTo(b.pos.x + b.width + 12, b.pos.y + b.height / 2);
                ctx.lineTo(b.pos.x + b.width, b.pos.y + b.height);
            } else {
                ctx.moveTo(b.pos.x, b.pos.y);
                ctx.lineTo(b.pos.x - 12, b.pos.y + b.height / 2);
                ctx.lineTo(b.pos.x, b.pos.y + b.height);
            }
            ctx.fill();

            // Draw Fins
            ctx.fillStyle = '#111827';
            const finSize = 8;
            if (dir > 0) {
                ctx.fillRect(b.pos.x, b.pos.y - finSize, 10, finSize);
                ctx.fillRect(b.pos.x, b.pos.y + b.height, 10, finSize);
            } else {
                ctx.fillRect(b.pos.x + b.width - 10, b.pos.y - finSize, 10, finSize);
                ctx.fillRect(b.pos.x + b.width - 10, b.pos.y + b.height, 10, finSize);
            }
        }
    });

    // Draw Lasers
    lasersRef.current.forEach(l => {
        ctx.save();
        ctx.globalAlpha = l.lifeTime / l.maxLifeTime;
        
        // Inner Core
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(Math.min(l.startX, l.endX), l.y + 2, Math.abs(l.endX - l.startX), l.height - 4);
        
        // Outer Glow
        ctx.fillStyle = l.color;
        ctx.fillRect(Math.min(l.startX, l.endX), l.y, Math.abs(l.endX - l.startX), l.height);
        
        // Glow effect
        ctx.shadowBlur = 20;
        ctx.shadowColor = l.color;
        ctx.fillRect(Math.min(l.startX, l.endX), l.y, Math.abs(l.endX - l.startX), l.height);
        
        ctx.restore();
    });

    // Draw Particles
    particlesRef.current.forEach(pt => {
      ctx.save();
      ctx.globalAlpha = pt.alpha;
      ctx.fillStyle = pt.color;
      // Shockwaves are circles
      if (pt.width > 50) {
          ctx.beginPath();
          ctx.arc(pt.pos.x + pt.width/2, pt.pos.y + pt.height/2, pt.width/2, 0, Math.PI*2);
          ctx.fill();
      } else {
          ctx.fillRect(pt.pos.x, pt.pos.y, pt.width, pt.height);
      }
      ctx.restore();
    });
  };

  const loop = () => {
    update();
    draw();
    requestRef.current = requestAnimationFrame(loop);
  };

  useEffect(() => {
    requestRef.current = requestAnimationFrame(loop);
    return () => {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  }, [gameState]);

  // Calculate Laser Cooldown Percentage for UI
  const laserReady = playerRef.current.laserTimer <= 0;
  const isDoubleLaser = playerRef.current.laserLevel > 1;
  const energyCount = (playerRef.current as any).energyCount || 0;

  return (
    <div className="relative group">
      {/* Canvas Container with retro CRT subtle effect border */}
      <div className="relative border-8 border-gray-800 rounded-lg shadow-2xl overflow-hidden">
        <canvas
          ref={canvasRef}
          width={CANVAS_WIDTH}
          height={CANVAS_HEIGHT}
          className="block bg-gray-900 w-full h-auto max-w-[1000px] cursor-crosshair"
          style={{ imageRendering: 'pixelated' }}
        />
        
        {/* UI Overlay */}
        <div className="absolute top-4 left-4 text-white font-mono text-xl select-none pointer-events-none drop-shadow-md flex gap-8">
          <div>
            <span className="font-bold text-yellow-400">SCORE:</span> {score.toString().padStart(6, '0')}
          </div>
          {/* Laser Status */}
          {gameState === GameState.PLAYING && (
              <div className="flex flex-col gap-1">
                  <div className={laserReady ? "text-cyan-400 animate-pulse font-bold" : "text-gray-600"}>
                      LASER {isDoubleLaser ? "(Lv.2)" : "(Lv.1)"}: {laserReady ? "READY [K]" : "CHARGING..."}
                  </div>
                  {!isDoubleLaser && (
                       <div className="text-xs text-emerald-400">
                           NEXT LVL: {energyCount}/{ENERGY_TO_LEVEL_UP} ENERGY
                       </div>
                  )}
              </div>
          )}
        </div>
        
        {/* Quit Button */}
        {gameState === GameState.PLAYING && (
            <button
                onClick={handleQuit}
                className="absolute top-4 right-4 px-4 py-2 bg-gray-800/50 hover:bg-red-600/90 text-white font-mono font-bold text-sm rounded border border-white/10 backdrop-blur-sm transition-all z-20"
            >
                QUIT [ESC]
            </button>
        )}
        
        {/* Controls Hint */}
        {gameState === GameState.PLAYING && (
            <div className="absolute bottom-4 left-4 text-gray-500 font-mono text-sm select-none pointer-events-none">
                [W/A/D] Move/Jump &nbsp; [J] Missile &nbsp; [K] Laser Beam
            </div>
        )}

        {/* Menu Screen */}
        {gameState === GameState.MENU && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/70 backdrop-blur-sm z-10">
            <h1 className="text-6xl font-black text-white mb-4 tracking-tighter italic transform -skew-x-6">
              STICKMAN <span className="text-red-500">SURVIVAL</span>
            </h1>
            <p className="text-gray-300 mb-8 text-lg">Defend yourself from the endless horde.</p>
            <button 
              onClick={initGame}
              className="px-8 py-4 bg-red-600 hover:bg-red-500 text-white text-xl font-bold rounded shadow-[0_0_20px_rgba(220,38,38,0.5)] transition-all transform hover:scale-105 active:scale-95"
            >
              START GAME
            </button>
          </div>
        )}

        {/* Game Over Screen */}
        {gameState === GameState.GAME_OVER && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-red-900/80 backdrop-blur-sm z-10">
            <h2 className="text-7xl font-bold text-white mb-2 drop-shadow-lg">WASTED</h2>
            <div className="text-2xl text-red-200 mb-8 font-mono">Final Score: {score}</div>
            <button 
              onClick={initGame}
              className="px-8 py-3 bg-white text-red-900 hover:bg-gray-200 font-bold rounded text-lg shadow-xl transition-all"
            >
              TRY AGAIN
            </button>
            <p className="mt-4 text-white/60 text-sm">Press Enter to Restart</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default GameCanvas;
