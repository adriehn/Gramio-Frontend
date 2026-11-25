import {
  Component,
  inject,
  AfterViewInit,
  DestroyRef,
  ElementRef,
  ViewChild,
  signal,
  computed
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthService } from '@core/services/auth.service';

import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

type ShowcaseTab = 'progreso' | 'historial' | 'diario';
type HistoryRange = 'semanal' | 'quincenal' | 'mensual';
type ProgressRange = '3m' | '6m' | '1y';

interface HistoryKpi {
  label: string;
  shortLabel: string;
  value: string;
  unit: string;
  target: string;
  delta: string;
  positive: boolean;
}

interface ProgressDataset {
  lastValue: string;
  change: string;
  count: number;
  points: { date: string; value: number }[];
}

const HISTORY_DATA: Record<
  HistoryRange,
  { period: string; daysLogged: string; progressPct: number; kpis: HistoryKpi[] }
> = {
  semanal: {
    period: 'Últimos 7 días',
    daysLogged: '6 / 7',
    progressPct: 86,
    kpis: [
      { label: 'Promedio diario de calorías', shortLabel: 'Calorías prom.', value: '2.142', unit: 'kcal', target: 'Objetivo: 2.158 kcal/día', delta: '-16 kcal vs obj.', positive: true },
      { label: 'Promedio diario de proteínas', shortLabel: 'Proteína prom.', value: '174,9', unit: 'g', target: 'Objetivo: 163,8 g/día', delta: '+11,1 g vs obj.', positive: true },
      { label: 'Promedio diario de carbohidratos', shortLabel: 'Carbos prom.', value: '221,4', unit: 'g', target: 'Objetivo: 228,3 g/día', delta: '-6,9 g vs obj.', positive: false },
      { label: 'Promedio diario de grasas', shortLabel: 'Grasas prom.', value: '61,9', unit: 'g', target: 'Objetivo: 65,5 g/día', delta: '-3,6 g vs obj.', positive: true },
      { label: 'Promedio diario de fibra', shortLabel: 'Fibra prom.', value: '27,4', unit: 'g', target: 'Objetivo: 30,2 g/día', delta: '-2,8 g vs obj.', positive: false }
    ]
  },
  quincenal: {
    period: 'Últimos 15 días',
    daysLogged: '13 / 15',
    progressPct: 87,
    kpis: [
      { label: 'Promedio diario de calorías', shortLabel: 'Calorías prom.', value: '2.185', unit: 'kcal', target: 'Objetivo: 2.158 kcal/día', delta: '+27 kcal vs obj.', positive: false },
      { label: 'Promedio diario de proteínas', shortLabel: 'Proteína prom.', value: '169,2', unit: 'g', target: 'Objetivo: 163,8 g/día', delta: '+5,4 g vs obj.', positive: true },
      { label: 'Promedio diario de carbohidratos', shortLabel: 'Carbos prom.', value: '231,0', unit: 'g', target: 'Objetivo: 228,3 g/día', delta: '+2,7 g vs obj.', positive: true },
      { label: 'Promedio diario de grasas', shortLabel: 'Grasas prom.', value: '63,8', unit: 'g', target: 'Objetivo: 65,5 g/día', delta: '-1,7 g vs obj.', positive: true },
      { label: 'Promedio diario de fibra', shortLabel: 'Fibra prom.', value: '25,8', unit: 'g', target: 'Objetivo: 30,2 g/día', delta: '-4,4 g vs obj.', positive: false }
    ]
  },
  mensual: {
    period: 'Últimos 30 días',
    daysLogged: '27 / 30',
    progressPct: 90,
    kpis: [
      { label: 'Promedio diario de calorías', shortLabel: 'Calorías prom.', value: '2.118', unit: 'kcal', target: 'Objetivo: 2.158 kcal/día', delta: '-40 kcal vs obj.', positive: true },
      { label: 'Promedio diario de proteínas', shortLabel: 'Proteína prom.', value: '166,5', unit: 'g', target: 'Objetivo: 163,8 g/día', delta: '+2,7 g vs obj.', positive: true },
      { label: 'Promedio diario de carbohidratos', shortLabel: 'Carbos prom.', value: '219,6', unit: 'g', target: 'Objetivo: 228,3 g/día', delta: '-8,7 g vs obj.', positive: false },
      { label: 'Promedio diario de grasas', shortLabel: 'Grasas prom.', value: '62,4', unit: 'g', target: 'Objetivo: 65,5 g/día', delta: '-3,1 g vs obj.', positive: true },
      { label: 'Promedio diario de fibra', shortLabel: 'Fibra prom.', value: '28,9', unit: 'g', target: 'Objetivo: 30,2 g/día', delta: '-1,3 g vs obj.', positive: true }
    ]
  }
};

const PROGRESS_DATA: Record<ProgressRange, ProgressDataset> = {
  '3m': {
    lastValue: '81,9 kg',
    change: '−3,8 kg',
    count: 5,
    points: [
      { date: '14 oct', value: 85.7 },
      { date: '24 oct', value: 84.5 },
      { date: '03 nov', value: 83.7 },
      { date: '12 nov', value: 82.8 },
      { date: '21 nov', value: 81.9 }
    ]
  },
  '6m': {
    lastValue: '81,9 kg',
    change: '−6,4 kg',
    count: 6,
    points: [
      { date: '28 sept', value: 88.3 },
      { date: '10 oct', value: 86.2 },
      { date: '21 oct', value: 84.4 },
      { date: '01 nov', value: 83.8 },
      { date: '11 nov', value: 82.9 },
      { date: '21 nov', value: 81.9 }
    ]
  },
  '1y': {
    lastValue: '81,9 kg',
    change: '−9,2 kg',
    count: 6,
    points: [
      { date: 'ene', value: 91.1 },
      { date: 'mar', value: 89.2 },
      { date: 'may', value: 87.6 },
      { date: 'jul', value: 85.8 },
      { date: 'sep', value: 83.9 },
      { date: 'hoy', value: 81.9 }
    ]
  }
};

const fmtDec = (n: number) => n.toFixed(1).replace('.', ',');

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './home.html',
  styleUrl: './home.css'
})
export class Home implements AfterViewInit {
  readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  @ViewChild('pageRoot', { static: true }) pageRoot!: ElementRef<HTMLElement>;

  readonly isMobile = signal(
    typeof window !== 'undefined' && window.matchMedia('(max-width: 768px)').matches
  );

  readonly activeTab = signal<ShowcaseTab>('progreso');
  readonly historyRange = signal<HistoryRange>('semanal');
  readonly progressRange = signal<ProgressRange>('6m');
  readonly selectedNodeIdx = signal<number | null>(null);

  readonly currentHistory = computed(() => HISTORY_DATA[this.historyRange()]);

  readonly progressChart = computed(() => {
    const dataset = PROGRESS_DATA[this.progressRange()];
    const pts = dataset.points;
    const minVal = Math.floor(Math.min(...pts.map(p => p.value)) - 0.6);
    const maxVal = Math.ceil(Math.max(...pts.map(p => p.value)) + 0.6);
    const span = Math.max(1, maxVal - minVal);

    const coords = pts.map((p, i) => {
      const x = (i / Math.max(1, pts.length - 1)) * 100;
      const y = 8 + ((maxVal - p.value) / span) * 82;
      return {
        x,
        y,
        date: p.date,
        valueLabel: `${fmtDec(p.value)} kg`,
        flip: i > pts.length * 0.65
      };
    });

    const linePath = coords
      .map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');
    const areaPath = `${linePath} L100 100 L0 100 Z`;

    return { ...dataset, coords, linePath, areaPath };
  });

  readonly activeNode = computed(() => {
    const coords = this.progressChart().coords;
    const idx = this.selectedNodeIdx();
    return idx !== null ? coords[idx] ?? coords[coords.length - 1] : coords[coords.length - 1];
  });

  private readonly prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor() {
    if (typeof window !== 'undefined') {
      const mql = window.matchMedia('(max-width: 768px)');
      const onChange = (e: MediaQueryListEvent) => {
        this.isMobile.set(e.matches);
        setTimeout(() => ScrollTrigger.refresh(), 60);
      };
      mql.addEventListener('change', onChange);
      this.destroyRef.onDestroy(() => mql.removeEventListener('change', onChange));
    }
  }

  setTab(tab: ShowcaseTab): void {
    this.activeTab.set(tab);
    this.selectedNodeIdx.set(null);
  }

  setHistoryRange(range: HistoryRange): void {
    this.historyRange.set(range);
  }

  setProgressRange(range: ProgressRange): void {
    this.progressRange.set(range);
    this.selectedNodeIdx.set(null);
  }

  ngAfterViewInit(): void {
    if (this.prefersReducedMotion) return;

    const root = this.pageRoot.nativeElement;
    const mm = gsap.matchMedia();

    // Animaciones Desktop (Modelo A)
    mm.add('(min-width: 769px)', () => {
      gsap.timeline({ defaults: { ease: 'power3.out' } })
        .from('.hero-copy > *', { opacity: 0, y: 24, duration: 0.65, stagger: 0.08 })
        .from('.hero-visual', { opacity: 0, y: 30, scale: 0.97, duration: 0.8 }, '-=0.45')
        .from('.hero-float-pill', { opacity: 0, y: 16, duration: 0.5 }, '-=0.3');

      gsap.to('.hero-visual', {
        y: -24,
        ease: 'none',
        scrollTrigger: {
          trigger: '.hero',
          start: 'top top',
          end: 'bottom top',
          scrub: 0.8
        }
      });

      gsap.utils.toArray<HTMLElement>('.reveal-block', root).forEach(el => {
        gsap.from(el, {
          opacity: 0,
          y: 34,
          duration: 0.6,
          ease: 'power2.out',
          scrollTrigger: {
            trigger: el,
            start: 'top 86%',
            toggleActions: 'play none none reverse'
          }
        });
      });

      gsap.from('.pillar-card', {
        opacity: 0,
        y: 26,
        duration: 0.5,
        stagger: 0.07,
        ease: 'power2.out',
        scrollTrigger: {
          trigger: '.pillars-grid',
          start: 'top 85%',
          toggleActions: 'play none none reverse'
        }
      });
    }, root);

    // Animaciones Mobile (Modelo B)
    mm.add('(max-width: 768px)', () => {
      gsap.from('.hero-copy > *', {
        opacity: 0,
        y: 20,
        duration: 0.6,
        stagger: 0.07,
        ease: 'power3.out'
      });

      gsap.utils.toArray<HTMLElement>('.bento-card, .closing-card', root).forEach(card => {
        gsap.from(card, {
          opacity: 0,
          y: 26,
          scale: 0.98,
          duration: 0.5,
          ease: 'power2.out',
          scrollTrigger: {
            trigger: card,
            start: 'top 90%',
            toggleActions: 'play none none reverse'
          }
        });
      });
    }, root);

    this.destroyRef.onDestroy(() => mm.revert());
  }
}