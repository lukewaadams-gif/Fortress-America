import './style.css';
import { defsMarkup } from './ui/minis';
import { App } from './ui/app';

document.querySelector('#defs defs')!.innerHTML = defsMarkup();
const app = new App(document.getElementById('root')!);
(window as unknown as { lsa: App }).lsa = app;
import { ADJ } from './game/map';
(window as unknown as { lsaDebug: unknown }).lsaDebug = { ADJ };
