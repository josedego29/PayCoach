# Verificación de videos precargados

- Fecha: 2026-12-19
- Método: búsqueda en YouTube por ejercicio (nombre en español e inglés) + verificación de cada candidato con oEmbed (`https://www.youtube.com/oembed?url=...&format=json`): se acepta solo con respuesta 200 (existe y permite embeber) y título que corresponde al ejercicio. `title` y `channel` (`author_name`) son los de oEmbed.
- Re-verificación final: todos los ids se volvieron a consultar por oEmbed, 0 fallas.

**Conteo final: 82 con video (38 en español, 44 en inglés), 22 sin video (`null`), de 104 ejercicios.**

| id | Ejercicio | youtubeId | Canal | Título (oEmbed) | Idioma |
|---|---|---|---|---|---|
| Butterfly | Aperturas en máquina (contractor de pecho) | R4GslAvpPE0 | Javi NewBody | 🔴CONTRACTORA de PECHO [Manual de instrucciones] 🤓 | en |
| Chin-Up | Dominadas con agarre supino | T9jzUiMtZbk | Sergio Tejeda | Dominadas supinas: aquí el BÍCEPS también trabaja | es |
| Cocoons | Encogimientos de piernas (capullo) | t2vQj0PmdCE | OriGym | How To Do Cocoon Exercise \| Exercise Demo | en |
| Crunches | Abdominales cortos (crunch) | OsUz898onTE | P4P Español | Marca tu abdomen: Abdominal Crunch | en |
| Inchworm | Gusanito (caminata de manos) | ZY2ji_Ho0dA | Leap Fitness | How to Do：INCHWORMS | en |
| Plank | Plancha | d0atctiI7Vw | DeportesUncomo | Cómo hacer la 𝗣𝗟𝗔𝗡𝗖𝗛𝗔 𝗣𝗘𝗥𝗙𝗘𝗖𝗧𝗔 por PRIMERA VEZ | es |
| Pullups | Dominadas | ZZbQ8x9BW4U | Oswal Candela | Dominadas perfectas en 3 pasos | es |
| Pushups | Flexiones de pecho | b2UagYWNErY | Blue Man | Cómo Hacer Flexiones (¡DEJA de Cometer Estos 5 Errores!) | es |
| Sit-Up | Abdominales completos | pCX65Mtc_Kk | Detroit Medical Center | How To Do a Sit Up Correctly | en |
| Superman | Superman (extensión de espalda) | 7p4l-KnxxaY | BuhoSalud | Superman: técnica paso a paso | es |
| 3_4_Sit-Up | Abdominales a tres cuartos | vvmcVK0CfHc | Get Right Results | Tutorial \| 3/4 Sit-Ups | en |
| 90_90_Hamstring | Estiramiento de isquiotibiales 90/90 | h_yZV27H684 | National Academy of Sports Medicine (NASM) | How to do a Static 90-90 Hamstring Stretch | en |
| Air_Bike | Bicicleta de aire (abdominales) | i6mPCVUrtNk | Bodybuilding.com | Air Bike - Ab Exercises - Bodybuilding.com | en |
| Ankle_Circles | Círculos de tobillo | kv8B9qga0zM | Estudio Training  | Cómo hacer círculos de tobillo | es |
| Anti-Gravity_Press | Press antigravedad con barra | HXbetYIM-AY | Buff Dudes | How to perform Anti-Gravity Press - Shoulders Exercise | en |
| Arm_Circles | Círculos de brazos | YTueIW_xapc | Your House Fitness | Cómo Hacer Círculos con los Brazos (Tutorial Paso a Paso) | es |
| Barbell_Curl | Curl de bíceps con barra | N5x5M1x1Gd0 | PureGym | How To Do A Barbell Bicep Curl | en |
| Barbell_Shrug | Encogimientos de hombros con barra | M_MjF5Nm_h4 | Renaissance Periodization | Barbell Shrug | en |
| Barbell_Squat | Sentadilla con barra | qsAkuNORgmk | Jeremy Ethier en Español | Cómo hacer sentadillas CORRECTAMENTE (4 pasos sencillos) | es |
| Bench_Dips | Fondos en banca | H6r0fh2-YNU | Javi NewBody | 🔴 Cómo hacer FONDOS en banco para TRICEPS  ✅ | es |
| Bicycling_Stationary | Bicicleta estática | NwwDBARCGgo | PureGym | How To Use The Stationary Bike | en |
| Bodyweight_Squat | Sentadilla con peso corporal | P-yaD24bUE8 | Runna | Bodyweight Squat Tutorial - Proper Form and Technique | en |
| Bradford_Rocky_Presses | Press Bradford con barra | 7aCSp9GtQDw | Buff Dudes Workouts | How to perform the BRADFORD PRESS - Shoulder Exercise Tutorial | en |
| Cable_Crossover | Cruce de poleas | XnaMi2Gb_9Q | HSNstore.com | Cruces en Polea con Cable / Cable Crossovers - HSN Guía Ejercicios | es |
| Cable_Crunch | Crunch en polea alta | ui3iEsYbXtI | Galvistrainer | Crunches abdominales en polea - Técnica correcta✅ - Galvistrainer | es |
| Cable_Shrugs | Encogimientos de hombros en polea | mqTvt5xLFIY | Sergio Tejeda | Encogimientos en polea: trapecio de VERDAD | es |
| Calf_Press | Elevación de talones en prensa | dhRz1Ns60Zg | PureGym | How To Do Calf Raises On The Leg Press | en |
| Cat_Stretch | Estiramiento del gato | FvrUJja1PFI | FisioOnline | Ejercicio para el dolor de espalda  Ejercicio del gato | es |
| Chair_Squat | Sentadilla en máquina Smith | IkultBvIbIw | Vitar Club | 🟢 Sentadilla en MULTIPOWER (SMITH): Técnica Segura para Piernas y Glúteos | es |
| Childs_Pose | Postura del niño | CLlAUN_r75k | DaleYogaATuVida | BALASANA - POSTURA DEL NIÑO \| Yoga para Principiantes | es |
| Concentration_Curls | Curl concentrado con mancuerna | FrOJpldJWC4 | EresFitness | Curl concentrado con mancuerna: Cómo hacerlo correctamente | es |
| Cross-Body_Crunch | Crunch cruzado | ypnN7fB9Qdk | Elliott Upton - Elements Online Coaching | Alternating Cross Body Crunch: Proper Form for Your Abs | en |
| Dead_Bug | Bicho muerto | GbSC02oU3To | Hinge Health | How to Do a Dead Bug: A Guide from Physical Therapists | en |
| Decline_Push-Up | Flexiones con pies elevados | 4vzeg9wCbtg | Zonapablo | FLEXIÓN con pies ELEVADOS TUTORIAL | es |
| Dip_Machine | Fondos en máquina | EBnq0A5L_wo | Colossus Fitness | How to PROPERLY Use The Tricep Dip Machine (TRY THIS) | en |
| Dumbbell_Flyes | Aperturas con mancuernas | OrlXQdNwNwM | Zonapablo | Aperturas de Pecho con Mancuernas en Banco Plano | es |
| Dumbbell_Lunges | Zancadas con mancuernas | -iGRWD09Jn8 | Zonapablo | Zancada con Mancuernas para PIERNAS y GLÚTEOS | es |
| Dumbbell_Raise | Elevaciones laterales con mancuernas | OCoQIC9ojAA | Zonapablo | Elevaciones Laterales con Mancuerna - Técnica Hombro | es |
| Dumbbell_Scaption | Elevación en V con mancuernas | v1Tn5yb29Ag | OrthoIndy | Scaption With Dumbbells | en |
| Dumbbell_Squat | Sentadilla con mancuernas | v_c67Omje48 | Bodybuilding.com | How to Dumbbell Squat \| Mike Hildebrandt | en |
| Elbow_Circles | Círculos de codos | m9Grt4tCtvo | Live Lean TV Daily Exercises | How To Do ELBOW CIRCLES (ELBOW MOBILITY EXERCISE) \| Exercise Demonstration Video and Guide | en |
| Elbows_Back | Apertura de codos hacia atrás | rhtadqkrWo0 | Leap Fitness | How to Do：ELBOWS BACK | en |
| External_Rotation | Rotación externa con mancuerna | 7jSfYgk8Bhs | DrVíctorLópez | Rotación Externa con Mancuerna (Ejercicio Manguito Rotador) | es |
| Fan_Bike | Bicicleta de aspas | RPY7HTGfOiU | Peak Human Performance | How to Use an Assault Bike | en |
| Fast_Skipping | Skipping rápido | 3vRPtmqKuWg | Vitar Club | SKIPPING o SPRINT ESTÁTICO ⚡Cómo hacerlo BIEN paso a paso | es |
| Finger_Curls | Curl de dedos con barra | mp61xNRZcrk | Buff Dudes | How to Perform Finger Curls Forearm Exercise | en |
| Flutter_Kicks | Patadas de aleteo en banca | ANVdMDaYRts | ScottHermanFitness | How To: Flutter Kicks | en |
| Glute_Kickback | Patada de glúteo en cuatro apoyos | BNDw4ciQoQI | Nuffield Health | Glute Kickbacks \| Nuffield Health | en |
| Goblet_Squat | Sentadilla goblet con pesa rusa | Mu7aVOjEBdA | Mobility Doc | How To: Goblet Squats | en |
| Hack_Squat | Sentadilla hack en máquina | NEyKZhc5u5A | Sergio Tejeda | Sentadilla hack: NO bajes así | es |
| Hammer_Curls | Curl martillo con mancuernas | znTSJ_2zJN0 | Sergio Tejeda | Curl martillo con mancuernas: la técnica PERFECTA | es |
| Incline_Push-Up | Flexiones inclinadas (manos elevadas) | tdplefUYz2I | Zonapablo | Flexiones INLCINADAS para PECHO | es |
| JM_Press | Press JM con barra | Tih5iHyELsE | Renaissance Periodization | JM Press | en |
| Jackknife_Sit-Up | Abdominales en V (navaja) | GEZ8NLbtc8Q | Bodybuilding.com | Jackknife Sit Up - Core / Abs - Bodybuilding.com | en |
| Kettlebell_Halo | Halo con pesa rusa | 13SFATc-mJ4 | Coach Gabe West | How to perform the Kettlebell Halo | en |
| Knee_Circles | Círculos de rodillas | fKCQELv0ZkM | UCLA Recreation | Knee Circles | en |
| Lateral_Bound | Saltos laterales | 1mStIPjEYqA | Strong Runner | Saltos Laterales | es |
| Monster_Walk | Caminata de monstruo con banda | snbNxUIUQPc | MedStar Health | Monster Walk Exercise Demonstration | en |
| Plyo_Push-up | Flexiones con palmada | FRo3b_Pfw3M | Howcast | How to Do a Plyo Push-Up & Clap Push-Up \| Boot Camp Workout | en |
| Preacher_Curl | Curl predicador con barra Z | wUX_jliIj3o | Vitar Club | 🟡 Curl de BÍCEPS PREDICADOR con barra Z 💪 (banco scott): Técnica segura y CONTROL | es |
| Pull_Through | Pull through en polea | i04NloqHYBE | Vitar Club | 🍑 PULL THROUGH en polea baja: técnica para activar GLÚTEO | es |
| Push-Up_Wide | Flexiones abiertas | dBJ4H-tgNL4 | Sergio Tejeda | Flexiones abiertas: así SÍ trabajas el pecho | es |
| Shotgun_Row | Remo en polea a una mano | OjtUzGBLtew | My PT Hub | Cable Shotgun Rows | en |
| Straight-Arm_Pulldown | Jalón con brazos estirados | G9uNaXGTJ4w | Renaissance Periodization | Straight Arm Pulldown | en |
| Thigh_Abductor | Abductores en máquina | 7Oa_6915l3M | Vitar Club | Cómo Hacer Abducciones de Glúteo en Máquina 💪 \| Técnica Correcta | es |
| Thigh_Adductor | Aductores en máquina | O7co9-r7a6M | Zonapablo | Máquina Aductores Sentado | es |
| Triceps_Pushdown | Extensión de tríceps en polea | HAS8uy73HqM | Galvistrainer | Extensión de Tríceps en Polea - Técnica Perfecta- Galvistrainer | es |
| Triceps_Stretch | Estiramiento de tríceps | MWzR-WE_nhU | Hinge Health | How to Do a Tricep Stretch: A Guide from Physical Therapists | en |
| Wrist_Circles | Círculos de muñecas | wRSk1_C6yOM | Rehab My Patient | Wrist Circles | en |
| Alternate_Hammer_Curl | Curl martillo alterno | YKJIOM6CM0o | All Strength Training | How to Do Alternating Hammer Curls \| Perfect Form in 30 Seconds | en |
| Butt_Lift_Bridge | Puente de glúteos | OUgsJ8-Vi0E | Airrosti Rehab Centers | How to Perform the Perfect Glute Bridge | en |
| Dumbbell_Bicep_Curl | Curl de bíceps con mancuernas | cBSD6mQIPQk | Nuffield Health | Dumbbell Bicep Curl \| Nuffield Health | en |
| Dumbbell_Incline_Row | Remo con mancuernas en banca inclinada | radVWm-e81I | DrVíctorLópez | Tutorial Remo Inclinado con Mancuernas / Rutina Espalda | es |
| Front_Leg_Raises | Balanceo de pierna al frente | nJxfSzASuCA | Estudio Training  | Cómo hacer el balanceo de piernas | es |
| Incline_Bench_Pull | Remo en banca inclinada boca abajo | D6lpHgyDItk | Zonapablo | Remo con 2 Mancuernas en Banco Inclinado | es |
| Knee_Tuck_Jump | Salto con rodillas al pecho | BDA3DERQKFk | FitnessBlender | Knee Tuck Jumps | en |
| Leg-Up_Hamstring_Stretch | Estiramiento de isquiotibiales acostado | 5P3E8Pec_L8 | PureGym | How To Do Lying Hamstring Stretch | en |
| Leverage_High_Row | Remo alto en máquina | YaeWXDXVKGE | Zonapablo | Remo Alto en Máquina para Espalda Alta | es |
| One-Arm_Dumbbell_Row | Remo con mancuerna | dFzUjzfih7k | Max Euceda | How to do the SINGLE ARM DUMBBELL ROW! \| 2 Minute Tutorial | en |
| Seated_Cable_Rows | Remo sentado en polea | JtTusrYzAos | EresFitness | Remo sentado en polea: Cómo hacerlo correctamente | es |
| Seated_Calf_Raise | Elevación de talones sentado | -ClDK8lLPas | Vitar Club | 🦵Elevaciones de TALONES sentado en máquina🔥Técnica correcta para ganar masa muscular | es |
| Hip_Extension_with_Bands | Extensión de cadera con banda | Zl-hfmxkti8 | The Ready State | How To Do A Banded Hip Extension (And Why) | en |

## Sin video (`null`)

Motivo común: no se encontró un video de técnica del mismo movimiento, de un canal reconocido, que pasara la verificación; ante la duda se dejó en `null`.

- `Butt-Ups` (Plancha con elevación de glúteos)
- `Bottoms_Up` (Elevación de cadera acostado)
- `Cable_Deadlifts` (Peso muerto en polea)
- `Car_Drivers` (Volante con disco)
- `Dancers_Stretch` (Estiramiento de bailarina)
- `Isometric_Wipers` (Limpiaparabrisas en plancha)
- `Jogging_Treadmill` (Trote en caminadora)
- `Leg_Lift` (Elevación de pierna hacia atrás)
- `Power_Partials` (Elevaciones parciales con mancuernas)
- `Runners_Stretch` (Estiramiento de corredor)
- `The_Straddle` (Estiramiento de piernas abiertas)
- `V-Bar_Pullup` (Dominadas con agarre en V)
- `Vertical_Swing` (Swing vertical con mancuerna)
- `Band_Skull_Crusher` (Rompecráneos con banda)
- `Body_Tricep_Press` (Fondos de tríceps en barra)
- `Cable_Incline_Pushdown` (Pullover en polea con banca inclinada)
- `Cable_Preacher_Curl` (Curl predicador en polea)
- `Dynamic_Back_Stretch` (Estiramiento dinámico de espalda)
- `Leverage_Iso_Row` (Remo en máquina a una mano)
- `Middle_Back_Stretch` (Estiramiento de espalda media)
- `Upper_Back_Stretch` (Estiramiento de espalda alta)
- `Ankle_On_The_Knee` (Estiramiento de glúteo (tobillo sobre rodilla))
