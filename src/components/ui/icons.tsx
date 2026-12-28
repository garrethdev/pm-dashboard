import {
  ArrowDown as PhArrowDown,
  ArrowLineDown as PhArrowLineDown,
  BookOpen as PhBookOpen,
  EnvelopeSimple as PhEnvelopeSimple,
  ArrowLineUp as PhArrowLineUp,
  Cursor as PhCursor,
  Image as PhImage,
  Info as PhInfo,
  TextAlignCenter as PhTextAlignCenter,
  TextAlignLeft as PhTextAlignLeft,
  TextAlignRight as PhTextAlignRight,
  TextT as PhTextT,
  DotsThreeVertical as PhDotsThreeVertical,
  LockSimple as PhLockSimple,
  PencilSimple as PhPencilSimple,
  Prohibit as PhProhibit,
  ArrowDownRight as PhArrowDownRight,
  ArrowLeft as PhArrowLeft,
  ArrowRight as PhArrowRight,
  ArrowSquareOut as PhArrowSquareOut,
  ArrowUp as PhArrowUp,
  ArrowUpRight as PhArrowUpRight,
  ArrowsClockwise as PhArrowsClockwise,
  ArrowsDownUp as PhArrowsDownUp,
  Bell as PhBell,
  CalendarBlank as PhCalendarBlank,
  CalendarDot as PhCalendarDot,
  CalendarDots as PhCalendarDots,
  Cards as PhCards,
  CaretDown as PhCaretDown,
  CaretLeft as PhCaretLeft,
  CaretRight as PhCaretRight,
  ChartBar as PhChartBar,
  Check as PhCheck,
  CheckCircle as PhCheckCircle,
  CircleNotch as PhCircleNotch,
  Cloud as PhCloud,
  Copy as PhCopy,
  CloudSlash as PhCloudSlash,
  DeviceMobile as PhDeviceMobile,
  DeviceMobileSlash as PhDeviceMobileSlash,
  DownloadSimple as PhDownloadSimple,
  FacebookLogo as PhFacebookLogo,
  FileMagnifyingGlass as PhFileMagnifyingGlass,
  FilmSlate as PhFilmSlate,
  FlowArrow as PhFlowArrow,
  Gear as PhGear,
  Globe as PhGlobe,
  Hand as PhHand,
  House as PhHouse,
  Images as PhImages,
  List as PhList,
  LinkSimple as PhLinkSimple,
  ListChecks as PhListChecks,
  MagnifyingGlass as PhMagnifyingGlass,
  Minus as PhMinus,
  Moon as PhMoon,
  Package as PhPackage,
  PauseCircle as PhPauseCircle,
  Play as PhPlay,
  PlayCircle as PhPlayCircle,
  Plus as PhPlus,
  Robot as PhRobot,
  Rows as PhRows,
  ShieldWarning as PhShieldWarning,
  Sidebar as PhSidebar,
  SidebarSimple as PhSidebarSimple,
  SignOut as PhSignOut,
  Sliders as PhSliders,
  SlidersHorizontal as PhSlidersHorizontal,
  Sparkle as PhSparkle,
  SquaresFour as PhSquaresFour,
  Stethoscope as PhStethoscope,
  Sun as PhSun,
  UserCheck as PhUserCheck,
  UserPlus as PhUserPlus,
  Users as PhUsers,
  Wallet as PhWallet,
  Warning as PhWarning,
  X as PhX,
  BookmarkSimple as PhBookmarkSimple,
  ClockCounterClockwise as PhClockCounterClockwise,
  DotsThree as PhDotsThree,
  Flag as PhFlag,
  MusicNote as PhMusicNote,
  PaintBrushBroad as PhPaintBrushBroad,
  Pause as PhPause,
  SealCheck as PhSealCheck,
  Table as PhTable,
  ThumbsDown as PhThumbsDown,
  ThumbsUp as PhThumbsUp,
  TrendUp as PhTrendUp,
  ArrowCounterClockwise as PhArrowCounterClockwise,
  ArrowsOutSimple as PhArrowsOutSimple,
  GridFour as PhGridFour,
  Funnel as PhFunnel,
  Trash as PhTrash,
  Upload as PhUpload,
  NotePencil as PhNotePencil,
  Compass as PhCompass,
  Hourglass as PhHourglass,
  Power as PhPower,
  UserSwitch as PhUserSwitch,
  ChatCircleDots as PhChatCircleDots,
  ShoppingCart as PhShoppingCart,
} from "@phosphor-icons/react/ssr";
import type { Icon as PhIcon, IconWeight } from "@phosphor-icons/react/lib";

/**
 * The app's icon vocabulary — one adapter over Phosphor, rendered at `fill`
 * weight.
 *
 * Everything imports from here rather than from the icon package directly, so
 * swapping the set or the weight is a change to this file and nothing else.
 * The names are the ones the codebase already used, which is why the migration
 * touched import lines only and never markup.
 *
 * Imports come from the `/ssr` entry: it is context-free and therefore safe in
 * both Server and Client Components, where the main entry reads its weight from
 * React context that a Server Component cannot provide.
 */
export interface IconProps {
  className?: string;
  size?: number | string;
}

/**
 * `fill` is the house weight. The exceptions are all glyphs that fill destroys
 * rather than merely restyles: a filled CircleNotch is a solid disc that spins
 * as a dot instead of a spinner, filled carets are solid wedges that read as a
 * shape rather than a direction, a filled X is a heavy slab where a close
 * affordance wants two thin strokes, and filled Plus/Minus are solid rounded
 * squares — the sign reads as knocked out of a block rather than drawn, which
 * makes a stepper look like two buttons stamped on top of the control instead
 * of two marks inside it (Garreth 2026-09-08).
 */
function icon(Base: PhIcon, name: string, weight: IconWeight = "fill") {
  const Wrapped = (props: IconProps) => <Base {...props} weight={weight} />;
  Wrapped.displayName = name;
  return Wrapped;
}

export const AlertTriangle = icon(PhWarning, "AlertTriangle");
export const ArrowDown = icon(PhArrowDown, "ArrowDown");
export const ArrowDownRight = icon(PhArrowDownRight, "ArrowDownRight");
export const ArrowLeft = icon(PhArrowLeft, "ArrowLeft");
export const ArrowRight = icon(PhArrowRight, "ArrowRight");
export const ArrowUp = icon(PhArrowUp, "ArrowUp");
export const ArrowUpDown = icon(PhArrowsDownUp, "ArrowUpDown");
export const ArrowUpRight = icon(PhArrowUpRight, "ArrowUpRight");
export const BarChart3 = icon(PhChartBar, "BarChart3");
export const Bell = icon(PhBell, "Bell");
export const CalendarClock = icon(PhCalendarDot, "CalendarClock");
export const CalendarDays = icon(PhCalendarDots, "CalendarDays");
export const CalendarRange = icon(PhCalendarBlank, "CalendarRange");
export const Check = icon(PhCheck, "Check");
export const Info = icon(PhInfo, "Info");
export const CheckCircle2 = icon(PhCheckCircle, "CheckCircle2");
export const ChevronDown = icon(PhCaretDown, "ChevronDown", "bold");
export const ChevronLeft = icon(PhCaretLeft, "ChevronLeft", "bold");
export const ChevronRight = icon(PhCaretRight, "ChevronRight", "bold");
export const Cloud = icon(PhCloud, "Cloud");
export const CloudOff = icon(PhCloudSlash, "CloudOff");
export const ExternalLink = icon(PhArrowSquareOut, "ExternalLink");
export const FacebookLogo = icon(PhFacebookLogo, "FacebookLogo");
export const FileSearch = icon(PhFileMagnifyingGlass, "FileSearch");
export const Film = icon(PhFilmSlate, "Film");
export const Globe = icon(PhGlobe, "Globe");
export const Images = icon(PhImages, "Images");
export const LayoutDashboard = icon(PhSquaresFour, "LayoutDashboard");
export const LayoutList = icon(PhCards, "LayoutList");
export const ListChecks = icon(PhListChecks, "ListChecks");
export const Loader2 = icon(PhCircleNotch, "Loader2", "bold");
export const LogOut = icon(PhSignOut, "LogOut");
/* Bold, not the house fill. `List` is three strokes and fill only thickens
 * them into slabs — the same reason the X below is drawn at regular. The two
 * are the mobile drawer's open and close, and they have to look like a pair. */
export const Menu = icon(PhList, "Menu", "bold");
export const Minus = icon(PhMinus, "Minus", "bold");
export const Moon = icon(PhMoon, "Moon");
export const Package = icon(PhPackage, "Package");
export const PanelLeft = icon(PhSidebar, "PanelLeft");
export const PanelLeftClose = icon(PhSidebarSimple, "PanelLeftClose");
export const PauseCircle = icon(PhPauseCircle, "PauseCircle");
export const Play = icon(PhPlay, "Play");
export const PlayCircle = icon(PhPlayCircle, "PlayCircle");
export const Plus = icon(PhPlus, "Plus", "bold");
export const RotateCw = icon(PhArrowsClockwise, "RotateCw");
export const Search = icon(PhMagnifyingGlass, "Search");
export const Settings = icon(PhGear, "Settings");
export const ShieldAlert = icon(PhShieldWarning, "ShieldAlert");
export const Sliders = icon(PhSliders, "Sliders");
export const SlidersHorizontal = icon(PhSlidersHorizontal, "SlidersHorizontal");
export const Smartphone = icon(PhDeviceMobile, "Smartphone");
export const Sparkles = icon(PhSparkle, "Sparkles");
export const Stethoscope = icon(PhStethoscope, "Stethoscope");
export const Sun = icon(PhSun, "Sun");
export const TriangleAlert = icon(PhWarning, "TriangleAlert");
export const UserCheck = icon(PhUserCheck, "UserCheck");
export const UserPlus = icon(PhUserPlus, "UserPlus");
export const Users = icon(PhUsers, "Users");
export const Wallet = icon(PhWallet, "Wallet");
export const Workflow = icon(PhFlowArrow, "Workflow");
export const X = icon(PhX, "X", "regular");
export const House = icon(PhHouse, "House");
export const CalendarDots = icon(PhCalendarDots, "CalendarDots");
export const Cards = icon(PhCards, "Cards");
export const FlowArrow = icon(PhFlowArrow, "FlowArrow");
export const ChartBar = icon(PhChartBar, "ChartBar");
export const Sparkle = icon(PhSparkle, "Sparkle");
export const Gear = icon(PhGear, "Gear");
export const SignOut = icon(PhSignOut, "SignOut");
/* The layout switch on a list of cards. Bold, not the house fill, and the
 * same two glyphs the Carousel Generator's render screen uses for Grid and
 * Rows (D5) — one switch should look the same wherever it appears. Fill turns
 * Rows' three bars into solid slabs, the same reason Menu is bold. */
export const SquaresFour = icon(PhSquaresFour, "SquaresFour", "bold");
export const Rows = icon(PhRows, "Rows", "bold");
/* A link that is still owed. Bold: at 16px a filled chain closes up into a
 * blob, where the outline still reads as two links. */
export const LinkSimple = icon(PhLinkSimple, "LinkSimple", "bold");
/* The two things you fetch before going to post. They stand in for the words
 * on a narrow card, where "Download video" will not fit beside "Copy
 * caption" (Garreth, 2026-09-22). */
export const Download = icon(PhDownloadSimple, "Download", "bold");
export const Copy = icon(PhCopy, "Copy", "bold");
/* Work the script does, not a person: it stands in for the word "Automated"
 * on a to-do row, where the label was wider than the task it described
 * (Garreth, 2026-09-22). Fill, the house weight — at 12px the outline robot
 * loses its face. */
export const Robot = icon(PhRobot, "Robot");
/* The other half of the warmup switch: work a person does. Fill, to match
 * the robot it sits beside. */
export const Hand = icon(PhHand, "Hand");
/* An account that is on no phone at all — the group at the end of the
 * by-phone view. A plain phone icon there would say the opposite. */
export const SmartphoneOff = icon(PhDeviceMobileSlash, "SmartphoneOff");
/* The ⋯ at the end of an account row that opens Edit account and Retire
 * account (P14). Bold: filled, the three dots merge into a bar at 16px. */
export const MoreVertical = icon(PhDotsThreeVertical, "MoreVertical", "bold");
/* A field that is shown but cannot be changed, such as the Profile name. */
export const Lock = icon(PhLockSimple, "Lock");
export const Pencil = icon(PhPencilSimple, "Pencil");
/* Retire, in the account menu: the account stops for good, which a bin
 * would misstate — nothing is deleted. */
export const Prohibit = icon(PhProhibit, "Prohibit");

/* The Carousel Generator's own vocabulary (D1 to D16), at the house weight. */
export const Bookmark = icon(PhBookmarkSimple, "Bookmark");
export const History = icon(PhClockCounterClockwise, "History");
export const DotsThree = icon(PhDotsThree, "DotsThree", "bold");
export const Flag = icon(PhFlag, "Flag");
export const MusicNote = icon(PhMusicNote, "MusicNote");
export const PaintBrush = icon(PhPaintBrushBroad, "PaintBrush");
export const Pause = icon(PhPause, "Pause");
export const SealCheck = icon(PhSealCheck, "SealCheck");
export const Table = icon(PhTable, "Table");
export const ThumbsDown = icon(PhThumbsDown, "ThumbsDown");
export const ThumbsUp = icon(PhThumbsUp, "ThumbsUp");
export const TrendUp = icon(PhTrendUp, "TrendUp");
export const Undo = icon(PhArrowCounterClockwise, "Undo", "bold");
export const Expand = icon(PhArrowsOutSimple, "Expand", "bold");
export const GridFour = icon(PhGridFour, "GridFour");
export const Funnel = icon(PhFunnel, "Funnel");
export const Trash = icon(PhTrash, "Trash");
export const Upload = icon(PhUpload, "Upload", "bold");
// The Studio's tool strip and inspector (D6, D11).
export const Cursor = icon(PhCursor, "Cursor");
export const TextT = icon(PhTextT, "TextT", "bold");
export const ImageIcon = icon(PhImage, "ImageIcon");
export const SidebarSimple = icon(PhSidebarSimple, "SidebarSimple");
export const TextAlignLeft = icon(PhTextAlignLeft, "TextAlignLeft", "bold");
export const TextAlignCenter = icon(PhTextAlignCenter, "TextAlignCenter", "bold");
export const TextAlignRight = icon(PhTextAlignRight, "TextAlignRight", "bold");
export const ArrowLineUp = icon(PhArrowLineUp, "ArrowLineUp", "bold");
export const ArrowLineDown = icon(PhArrowLineDown, "ArrowLineDown", "bold");
// Trends (D10): the section rail and the search box.
export const EnvelopeSimple = icon(PhEnvelopeSimple, "EnvelopeSimple");
export const BookOpen = icon(PhBookOpen, "BookOpen");
export const MagnifyingGlass = icon(PhMagnifyingGlass, "MagnifyingGlass", "bold");

/* "Send a report", one of the two actions under the floating report button
 * in the bottom-right corner (Garreth, 2026-10-09). The button itself is the
 * Flag above. */
export const NotePencil = icon(PhNotePencil, "NotePencil");

/* Warmups page (Garreth, 2026-10-28): what each kind of stopped warmup is
 * drawn with. */
export const Compass = icon(PhCompass, "Compass");
export const Hourglass = icon(PhHourglass, "Hourglass");
export const Power = icon(PhPower, "Power");
export const UserSwitch = icon(PhUserSwitch, "UserSwitch");
export const ChatCircleDots = icon(PhChatCircleDots, "ChatCircleDots");
// Buying comments on SocialFlared (Comment Generator, 2026-12-01).
export const ShoppingCart = icon(PhShoppingCart, "ShoppingCart");
