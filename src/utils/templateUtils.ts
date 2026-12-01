// Template Download Helpers with UTF-8 BOM for Microsoft Excel Compatibility

export interface TemplateDefinition {
  id: string;
  filename: string;
  titleUz: string;
  descriptionUz: string;
  icon: string;
  headers: string[];
  sampleRows: string[][];
}

export const IMPORT_TEMPLATES: TemplateDefinition[] = [
  {
    id: 'products',
    filename: 'mahsulotlar_import_shablon.csv',
    titleUz: "Mahsulotlar (Katalog) Import Shablon",
    descriptionUz: "Mahsulotlar nomi, shtrix-kod, SKU, sotish narxi, tannarxi, o'lchov birligi va brend ma'lumotlarini ommaviy yuklash uchun shablon",
    icon: '📦',
    headers: [
      'Mahsulot Nomi (Uz)',
      'Kategoriya ID',
      'Shtrix Kod (Barcode)',
      'SKU Kodi',
      'Sotish Narxi (UZS)',
      'Tannarx (UZS)',
      'O\'lchov Birligi',
      'Brend',
      'Minimal Zaxira Chegarasi',
    ],
    sampleRows: [
      [
        'Ichimlik 1.5L (Namuna)',
        'cat_drinks',
        '4780000000001',
        'SKU-001',
        '14000',
        '10500',
        'dona',
        'NDGROUP',
        '50',
      ],
      [
        'Sut mahsuloti 1L (Namuna)',
        'cat_dairy',
        '4780000000002',
        'SKU-002',
        '18000',
        '13500',
        'dona',
        'NDGROUP',
        '30',
      ],
    ],
  },
  {
    id: 'clients',
    filename: 'mijozlar_crm_import_shablon.csv',
    titleUz: "B2B Mijozlar (CRM) Import Shablon",
    descriptionUz: "Distributsiya mijozlari, do'kon nomlari, INN, telefon, manzil, kredit limiti va biriktirilgan teritoriyalarni import qilish shabloni",
    icon: '🏢',
    headers: [
      'Kompaniya Nomi (Mijoz)',
      'INN Raqami',
      'Mas\'ul Shaxs',
      'Telefon Raqami',
      'Manzil',
      'Kredit Limiti (UZS)',
      'Boshlang\'ich Qarz (UZS)',
      'Teritoriya Nomi',
      'Biriktirilgan Agent',
    ],
    sampleRows: [
      [
        '"Namuna Savdo" MCHJ',
        '300000001',
        'Mas\'ul Shaxs',
        '+998 90 000 00 01',
        'Namangan sh., Markaziy ko\'cha 1',
        '50000000',
        '0',
        '1-hudud',
        'Agent 1',
      ],
      [
        '"Hamkor Market" XK',
        '300000002',
        'Mas\'ul Shaxs 2',
        '+998 90 000 00 02',
        'Namangan vil., Savdo majmuasi',
        '30000000',
        '0',
        '2-hudud',
        'Agent 2',
      ],
    ],
  },
  {
    id: 'categories',
    filename: 'kategoriyalar_import_shablon.csv',
    titleUz: "Kategoriyalar Import Shablon",
    descriptionUz: "Mahsulot toifalari va bo'limlarini import qilish shabloni",
    icon: '🗂️',
    headers: [
      'Kategoriya ID',
      'Kategoriya Nomi (Uz)',
      'Kategoriya Nomi (Ru)',
      'Tartib Raqami',
      'Tavsif',
    ],
    sampleRows: [
      [
        'cat_grocery',
        'Oziq-ovqat va Baqallik',
        'Продукты питания',
        '1',
        'Oziq-ovqat va baqallik mahsulotlari bo\'limi',
      ],
      [
        'cat_drinks',
        'Ichimliklar va Sharbatlar',
        'Напитки и Соки',
        '2',
        'Barcha turdagi salqin ichimliklar va sharbatlar',
      ],
    ],
  },
  {
    id: 'staff',
    filename: 'xodimlar_agentlar_import_shablon.csv',
    titleUz: "Xodimlar va Agentlar Import Shablon",
    descriptionUz: "Savdo agentlari, kuryerlar, kassa xodimlari va omborchilarni ommaviy kiritish shabloni",
    icon: '👥',
    headers: [
      'Xodim F.I.O.',
      'Roli (sales_agent/driver/warehouse_manager/cashier)',
      'Telefon Raqami',
      'Email',
      'Biriktirilgan Filial ID',
      'Biriktirilgan Teritoriya',
    ],
    sampleRows: [
      [
        'Savdo Agenti 1',
        'sales_agent',
        '+998 90 000 00 10',
        'agent@ndgroup.uz',
        'wh_main',
        '1-hudud',
      ],
      [
        'Yetkazib Beruvchi 1',
        'driver',
        '+998 90 000 00 11',
        'kuryer@ndgroup.uz',
        'wh_main',
        '1-hudud',
      ],
    ],
  },
  {
    id: 'territories',
    filename: 'teritoriyalar_import_shablon.csv',
    titleUz: "Teritoriyalar (Hududlar) Import Shablon",
    descriptionUz: "Agentlar va do'konlar biriktiriladigan hudud va tumanlarni import qilish shabloni",
    icon: '📍',
    headers: [
      'Teritoriya Nomi',
      'Hudud Kodi (Qisqartma)',
      'Izoh va Chegaralari',
    ],
    sampleRows: [
      [
        'Namangan shahri',
        'NAM',
        'Markaziy hudud va savdo nuqtalari',
      ],
      [
        'Tumanlar yo\'nalishi',
        'TUM',
        'Tumanlararo dillerlik yo\'nalishi',
      ],
    ],
  },
];

export function generateCsvContent(headers: string[], sampleRows: string[][]): string {
  const escapeCell = (cell: string) => {
    if (cell.includes(',') || cell.includes('"') || cell.includes('\n')) {
      return `"${cell.replace(/"/g, '""')}"`;
    }
    return cell;
  };

  const lines = [
    headers.map(escapeCell).join(','),
    ...sampleRows.map((row) => row.map(escapeCell).join(',')),
  ];

  // UTF-8 BOM prefix \uFEFF ensures Excel displays Uzbek characters cleanly
  return '\uFEFF' + lines.join('\r\n');
}

export function downloadTemplateById(templateId: string): void {
  const template = IMPORT_TEMPLATES.find((t) => t.id === templateId);
  if (!template) return;

  const csvContent = generateCsvContent(template.headers, template.sampleRows);
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', template.filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
