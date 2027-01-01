/**
 * Every icon of the app, by what it means (design system E21, E22, E23). Pages import from here, never
 * from `lucide-react` (ESLint): an action or a thing has exactly one icon, and a new one is added here
 * with a name that says what it is for.
 *
 * Sizes: 16 px (`size-4`, the default inside a `Button`) in text and buttons, 20 px (`size-5`) in rows,
 * 24 px (`size-6`) in the header and in bars. "Speichern zur Wiederverwendung" is `IconSaveForReuse`,
 * once saved `IconSaved`, without a word next to it.
 */
export type { LucideIcon as IconType } from 'lucide-react';

// Actions. One icon per action in the whole app: never import another one for the same thing.
export {
  Plus as IconAdd,
  Trash2 as IconDelete,
  X as IconClose,
  // Leaving a part out of this one logging (an ingredient, an activity): the X at the end of its row.
  X as IconRemove,
  Pencil as IconEdit,
  MoreHorizontal as IconMore,
  BookmarkPlus as IconSaveForReuse,
  BookmarkCheck as IconSaved,
  Copy as IconCopy,
  ClipboardPaste as IconPaste,
  ClipboardX as IconClipboardClear,
  Share as IconShare,
  Download as IconDownload,
  Upload as IconUpload,
  RefreshCw as IconRefresh,
  RotateCcw as IconReanalyze,
  // Bringing back the removed parts of a page ("Wiederherstellen" in its ⋯, `HeadMenu` kind `restore`).
  Undo2 as IconRestore,
  // Taking back what was done last (`HeadMenu` kind `undo`): the same arrow back; and doing it once more (kind `redo`).
  Undo2 as IconUndo,
  Redo2 as IconRedo,
  Search as IconSearch,
  ArrowUp as IconSend,
  // The trend of the glucose value (only in `GlucoseValue`).
  ArrowUp as IconArrowUp,
  ArrowUpRight as IconArrowSlightUp,
  ArrowRight as IconArrowFlat,
  ArrowDownRight as IconArrowSlightDown,
  ArrowDown as IconArrowDown,
  ListChecks as IconSelect,
  // The folded filters of a collection (`ListTile`).
  ListFilter as IconFilter,
  // Putting chosen things into a group or moving them elsewhere (`HeadMenu` kind `arrange`), and the way back.
  Group as IconArrange,
  Ungroup as IconUngroup,
  Eye as IconShow,
  EyeOff as IconHide,
  Play as IconPlay,
  Pause as IconPause,
  Flashlight as IconTorch,
  Keyboard as IconKeyboard,
  Mic as IconMic,
  Camera as IconCamera,
  Images as IconLibrary,
  // Picking files (the Files app), beside the camera and the photo library.
  File as IconFile,
  ImagePlus as IconPhotoAdd,
  ScanBarcode as IconBarcode,
  ScanText as IconLabel,
  Calculator as IconCalculate,
  LogIn as IconSignIn,
  LogOut as IconSignOut,
  History as IconHistory,
} from 'lucide-react';

// Direction and state.
export {
  ChevronLeft as IconBack,
  ChevronRight as IconForward,
  ChevronDown as IconExpand,
  ChevronUpIcon as IconCollapse,
  Check as IconCheck,
  CheckCircle2 as IconDone,
  // The open counterpart of `IconDone`: an entry that is not ticked off yet (`CheckItemRow`).
  Circle as IconNotDone,
  CircleIcon as IconDot,
  LoaderCircle as IconBusy,
  TriangleAlert as IconWarning,
  CircleAlert as IconError,
  Info as IconInfo,
  Cloud as IconSynced,
  CloudOff as IconNotSynced,
  WifiOff as IconOffline,
  Globe as IconOnline,
  Pin as IconPinned,
  // Taking a pin off (the pin layer of a swiped row that is pinned already).
  PinOff as IconUnpin,
  // A row that cannot be deleted (a standard name), in the place of the trash: a sign, never a button.
  Lock as IconLocked,
  Bookmark as IconSavedItem,
  TrendingUp as IconTrendUp,
  TrendingDown as IconTrendDown,
} from 'lucide-react';

// Things of the app.
export {
  BookOpen as IconDiary,
  BarChart3 as IconReports,
  ChartLine as IconChart,
  Menu as IconMenu,
  Utensils as IconFood,
  UtensilsCrossed as IconMeals,
  Salad as IconOwnFood,
  ListPlus as IconMealGroup,
  Dumbbell as IconTraining,
  ClipboardList as IconTrainingPlan,
  Volleyball as IconOwnSport,
  Footprints as IconSteps,
  Scale as IconWeight,
  Syringe as IconBolus,
  // The glucose readings (the access page under "Mehr"): a pulse line, for the droplet is creatine.
  Activity as IconGlucose,
  Droplet as IconCreatine,
  Target as IconGoal,
  ShoppingBasket as IconShopping,
  // The accesses of other programs (a token each).
  KeyRound as IconAccess,
  Printer as IconPrint,
  Sparkles as IconAi,
  ImageIcon as IconPhoto,
  ImageOff as IconPhotoMissing,
  Scan as IconScanFrame,
  PackageSearch as IconUnknownProduct,
  Columns2 as IconCompare,
  LayoutGrid as IconGallery,
  Clock as IconTime,
  CalendarDays as IconDate,
  Moon as IconNight,
  Sun as IconLight,
  Sunrise as IconDayStart,
  Monitor as IconScreen,
  Palette as IconAppearance,
  BellRing as IconReminder,
  Database as IconData,
  User as IconProfile,
  UserCog as IconAccount,
  PersonStanding as IconBody,
  ListOrdered as IconMealNames,
} from 'lucide-react';

// What only the desktop variant has: its navigation, the order of a table, which cards show.
export {
  LayoutDashboard as IconDashboard,
  CalendarRange as IconPlan,
  Minus as IconLess,
  Microscope as IconNutrients,
  Settings as IconSettings,
  PanelLeftClose as IconSidebarClose,
  PanelLeftOpen as IconSidebarOpen,
  ArrowUpDown as IconSort,
  SlidersHorizontal as IconCustomize,
} from 'lucide-react';

// Pictures of another program's buttons, shown inside a sentence (install steps).
export { EllipsisVertical as IconChromeMenu, SquarePlus as IconHomeScreen } from 'lucide-react';
