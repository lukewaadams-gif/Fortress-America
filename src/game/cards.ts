import type { UnitType } from './types';

export type Card =
  | { kind: 'resSector'; title: string; text: string; sector: string; n: number }
  | { kind: 'resNear'; title: string; text: string; region: string; n: number }
  | { kind: 'units'; title: string; text: string; region: string; types: UnitType[] }
  | { kind: 'vets'; title: string; text: string; region: string; n: number }
  | { kind: 'airlift'; title: string; text: string; n: number }
  | { kind: 'strike'; title: string; text: string; sector: string; n: number };

// Original "breaking news" style resistance reports.
export const CARDS: Card[] = [
  { kind: 'resSector', title: 'Ranchers Take Up Arms', text: 'Cattle country refuses to yield. Armed ranch hands harass enemy columns across the Plains.', sector: 'P', n: 3 },
  { kind: 'resSector', title: 'Plains Militias Mobilize', text: 'County sheriffs deputize hundreds of volunteers across the heartland.', sector: 'P', n: 2 },
  { kind: 'resSector', title: 'Backcountry Guides Strike', text: 'Hunting guides lead raids from the high passes of the Rockies.', sector: 'R', n: 4 },
  { kind: 'resSector', title: 'Mountain Cells Form', text: 'Small bands slip down from the ridgelines to cut enemy supply roads.', sector: 'R', n: 2 },
  { kind: 'resSector', title: 'Desert Irregulars', text: 'Off-road crews ambush convoys across the western deserts.', sector: 'W', n: 3 },
  { kind: 'resSector', title: 'Coastal Underground', text: 'Dockworkers and fishermen form a resistance network along the Pacific.', sector: 'W', n: 2 },
  { kind: 'resSector', title: 'Bayou Raiders', text: 'Swamp-savvy locals strike invaders from the waterways of the South.', sector: 'S', n: 3 },
  { kind: 'resSector', title: 'Southern Partisans Rise', text: 'Church halls become recruiting stations across the South.', sector: 'S', n: 2 },
  { kind: 'resSector', title: 'Appalachian Holdouts', text: 'Hollow-born fighters refuse to surrender the eastern hills.', sector: 'E', n: 3 },
  { kind: 'resSector', title: 'Rail Yard Sabotage', text: 'Railroad crews organize into resistance cells across the East.', sector: 'E', n: 2 },
  { kind: 'resSector', title: 'Farm Belt Uprising', text: 'Grain elevators burn as farmers deny the enemy the harvest.', sector: 'P', n: 2 },
  { kind: 'resSector', title: 'Canyon Country Fighters', text: 'Climbers and river guides open a front in the canyonlands.', sector: 'R', n: 3 },
  { kind: 'resNear', title: 'Students Organize', text: 'University students form brigades around Chicago.', region: 'ILN', n: 2 },
  { kind: 'resNear', title: 'Steelworkers Hold the Line', text: 'Mill crews barricade the river valleys around Pittsburgh.', region: 'PAW', n: 2 },
  { kind: 'resNear', title: 'Oil Field Crews Resist', text: 'Roughnecks sabotage refineries and fight back near Houston.', region: 'TXE', n: 3 },
  { kind: 'resNear', title: 'Gateway City Defiant', text: 'Volunteers stream toward St. Louis to defend the river crossings.', region: 'MO', n: 3 },
  { kind: 'resNear', title: 'Mile High Militia', text: 'Denver neighborhoods arm themselves against the advance.', region: 'COE', n: 2 },
  { kind: 'resNear', title: 'Peach State Resistance', text: 'Atlanta becomes the hub of a southern underground.', region: 'GA', n: 2 },
  { kind: 'units', title: 'Detroit Retools', text: 'Assembly lines in Detroit roll out new armor around the clock.', region: 'MIL', types: ['tank', 'tank', 'art'] },
  { kind: 'units', title: 'Wichita Air Works', text: 'Kansas aircraft plants push out replacement airframes.', region: 'KS', types: ['heli', 'bomb'] },
  { kind: 'units', title: 'Texas Armor Depot', text: 'A reserve depot near Dallas reactivates mothballed vehicles.', region: 'TXN', types: ['tank', 'art', 'inf'] },
  { kind: 'units', title: 'Rotor Plant Online', text: 'A Connecticut rotorcraft plant delivers helicopters to the front.', region: 'CTRI', types: ['heli', 'heli'] },
  { kind: 'units', title: 'Twin Cities Arsenal', text: 'Minnesota arsenals equip a fresh mechanized brigade.', region: 'MN', types: ['tank', 'art', 'heli'] },
  { kind: 'units', title: 'Desert Boneyard Reactivated', text: 'Stored aircraft at an Arizona boneyard are returned to service.', region: 'AZ', types: ['bomb', 'heli'] },
  { kind: 'vets', title: 'Veterans Rally', text: 'Retired soldiers report for duty around Kansas City.', region: 'KS', n: 3 },
  { kind: 'vets', title: 'Guard Units Reform', text: 'Scattered National Guard companies regroup near Atlanta.', region: 'GA', n: 3 },
  { kind: 'vets', title: 'Reservists Called Up', text: 'Reserve infantry assemble near Oklahoma City.', region: 'OK', n: 2 },
  { kind: 'airlift', title: 'Emergency Airlift', text: 'Transport aircraft drop a relief force into a besieged city.', n: 3 },
  { kind: 'strike', title: 'Special Forces Raid', text: 'Commandos hit enemy positions across the West.', sector: 'W', n: 2 },
  { kind: 'strike', title: 'Night Raid in the East', text: 'Ranger teams destroy enemy equipment in the East.', sector: 'E', n: 2 },
];
