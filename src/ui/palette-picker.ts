const palettes = [
  { id: 'alpine-meadow', name: 'Alpine Meadow', translation: 'Альпийский луг' },
  { id: 'wildflower', name: 'Wildflower', translation: 'Полевые цветы' },
  { id: 'citrus-grove', name: 'Citrus Grove', translation: 'Цитрусовая роща' },
  { id: 'ocean-bloom', name: 'Ocean Bloom', translation: 'Морское цветение' },
  { id: 'golden-valley', name: 'Golden Valley', translation: 'Золотая долина' },
  { id: 'botanical-dream', name: 'Botanical Dream', translation: 'Ботаническая мечта' },
  { id: 'tropical-garden', name: 'Tropical Garden', translation: 'Тропический сад' },
  { id: 'sunset-meadow', name: 'Sunset Meadow', translation: 'Закатный луг' },
  { id: 'blue-mountain', name: 'Blue Mountain', translation: 'Голубые горы' },
  { id: 'spring-awakening', name: 'Spring Awakening', translation: 'Пробуждение весны' },
  { id: 'sage-sand', name: 'Sage & Sand', translation: 'Шалфей и песок' },
  { id: 'olive-garden', name: 'Olive Garden', translation: 'Оливковый сад' },
  { id: 'warm-clay', name: 'Warm Clay', translation: 'Тёплая глина' },
  { id: 'forest-mist', name: 'Forest Mist', translation: 'Лесная дымка' },
  { id: 'coastal-earth', name: 'Coastal Earth', translation: 'Прибрежная земля' },
  { id: 'honey-moss', name: 'Honey & Moss', translation: 'Мёд и мох' },
  { id: 'nordic-nature', name: 'Nordic Nature', translation: 'Северная природа' },
  { id: 'terracotta-sage', name: 'Terracotta & Sage', translation: 'Терракота и шалфей' },
  { id: 'mushroom-fern', name: 'Mushroom & Fern', translation: 'Грибы и папоротник' },
  { id: 'apricot-meadow', name: 'Apricot Meadow', translation: 'Абрикосовый луг' },
];

const storageKey = 'healthy-sound.palette';

export function setupPalettePicker(picker: HTMLElement, onChange: () => void): void {
  const trigger = picker.querySelector<HTMLButtonElement>('.palette-trigger')!;
  const menu = picker.querySelector<HTMLElement>('.palette-menu')!;
  const current = picker.querySelector<HTMLElement>('#palette-value')!;
  const template = picker.querySelector<HTMLTemplateElement>('#palette-option-template')!;
  const root = document.documentElement;
  const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!;

  let selected = 0;
  try {
    const saved = localStorage.getItem(storageKey);
    selected = Math.max(0, palettes.findIndex((palette) => palette.id === saved));
  } catch {
    // Use the default if the browser blocks storage.
  }

  const options = palettes.map((palette, index) => {
    const option = template.content.querySelector('button')!.cloneNode(true) as HTMLButtonElement;
    option.querySelector<HTMLElement>('.palette-swatches')!.dataset.palette = palette.id;
    option.querySelector('.palette-name')!.textContent = palette.name;
    option.querySelector('.palette-translation')!.textContent = palette.translation;
    option.addEventListener('click', () => {
      options[selected].setAttribute('aria-checked', 'false');
      selected = index;
      applyPalette();
      closeMenu(true);
      try {
        localStorage.setItem(storageKey, palette.id);
      } catch {
        // The choice still applies to the current page.
      }
    });
    return option;
  });

  function applyPalette() {
    const palette = palettes[selected];
    root.dataset.palette = palette.id;
    current.textContent = palette.name;
    options[selected].setAttribute('aria-checked', 'true');
    themeColor.content = getComputedStyle(root).getPropertyValue('--palette-background').trim();
    onChange();
  }

  function openMenu(index: number) {
    menu.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    options[index].focus();
  }

  function closeMenu(restoreFocus = false) {
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus) trigger.focus({ preventScroll: true });
    menu.hidden = true;
  }

  trigger.addEventListener('click', () => {
    if (menu.hidden) openMenu(selected);
    else closeMenu(true);
  });
  trigger.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    openMenu(event.key === 'ArrowDown' ? 0 : options.length - 1);
  });
  menu.addEventListener('keydown', (event) => {
    const index = options.indexOf(document.activeElement as HTMLButtonElement);
    const last = options.length - 1;
    let next: number;
    switch (event.key) {
      case 'ArrowDown': next = index === last ? 0 : index + 1; break;
      case 'ArrowUp': next = index <= 0 ? last : index - 1; break;
      case 'Home': next = 0; break;
      case 'End': next = last; break;
      case 'Escape':
        event.preventDefault();
        closeMenu(true);
        return;
      case 'Tab':
        closeMenu(true);
        return;
      default: return;
    }
    event.preventDefault();
    options[next].focus();
  });

  picker.addEventListener('focusout', (event) => {
    if (event.relatedTarget instanceof Node && !picker.contains(event.relatedTarget)) closeMenu();
  });
  document.addEventListener('pointerdown', (event) => {
    if (!menu.hidden && event.target instanceof Node && !picker.contains(event.target)) closeMenu();
  });

  menu.append(...options);
  applyPalette();
}

export function setupPaletteLightening(slider: HTMLInputElement, readout: HTMLElement, onChange: () => void): void {
  const key = 'healthy-sound.palette-lightening';
  try {
    const saved = localStorage.getItem(key);
    if (saved && /^\d{1,3}$/.test(saved) && Number(saved) <= Number(slider.max)) slider.value = saved;
  } catch {
    // Use the default if the browser blocks storage.
  }

  function applyLightening() {
    const percentage = `${slider.value}%`;
    document.documentElement.style.setProperty('--palette-lightening', String(slider.valueAsNumber / 100));
    readout.textContent = percentage;
    slider.setAttribute('aria-valuetext', percentage);
    onChange();
  }

  slider.addEventListener('input', applyLightening);
  slider.addEventListener('change', () => {
    try {
      localStorage.setItem(key, slider.value);
    } catch {
      // The choice still applies to the current page.
    }
  });
  applyLightening();
}
