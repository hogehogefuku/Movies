export interface BreadcrumbItem {
  name: string;
  path: string;
}

export interface PictureFolderItem {
  name: string;
  path: string;
  imageCount: number;
  subfolderCount: number;
  coverImagePath: string | null;
  lastModified: string | null;
}

export interface PictureImageItem {
  name: string;
  path: string;
  sizeBytes: number;
  lastModified: string | null;
  extension: string;
}

export interface PictureBrowseResponse {
  currentPath: string;
  breadcrumbs: BreadcrumbItem[];
  folders: PictureFolderItem[];
  images: PictureImageItem[];
}

export interface Picture {
  id: number;
  uid: string;
  title: string;
  path: string;
  relativePath: string;
  coverImage: string | null;
  pageCount: number;
  createdate: string | null;
  author: string | null;
  accessCount: number;
  favoriteLevel: number;
  keywords: string | null;
  startPage: number;
  endPage: number | null;
  hasStats: boolean;
}

export interface PictureStatsRequest {
  author?: string | null;
  accessCount?: number;
  favoriteLevel: number;
  keywords?: string | null;
  startPage: number;
  endPage?: number | null;
}

export interface PicturePageItem {
  pageNumber: number;
  name: string;
  path: string;
  sizeBytes: number;
  extension: string;
  inRange: boolean;
}

export interface PicturePagesResponse {
  pictureId: number;
  totalPages: number;
  startPage: number;
  endPage: number;
  pages: PicturePageItem[];
}

export type PictureSortField =
  | 'accessCount'
  | 'favoriteLevel'
  | 'createdate'
  | 'author'
  | 'title'
  | 'pageCount'
  | 'id';
