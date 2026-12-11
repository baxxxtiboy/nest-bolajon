import type { QueryPaginationDto } from '../../common/dto/query-pagination.dto';
import type { IPageRes, ISuccessRes } from '../../common/interface';

export function successRes<T>(data: T, statusCode = 200): ISuccessRes<T> {
  return { statusCode, message: 'success', data };
}

// repository.findAndCount() natijasini sahifali javobga aylantiradi
export function pageRes<T>(
  [data, totalElements]: [T[], number],
  { page, limit }: QueryPaginationDto,
): IPageRes<T> {
  return {
    ...successRes(data),
    totalElements,
    totalPages: Math.ceil(totalElements / limit),
    currentPage: page,
    pageSize: limit,
  };
}

export function skipTake({ page, limit }: QueryPaginationDto) {
  return { skip: (page - 1) * limit, take: limit };
}
