import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Roles } from '../../common/decorator';
import { QueryPaginationDto } from '../../common/dto/query-pagination.dto';
import { UserRole } from '../../common/enum';
import { CreatePromoDto, UpdatePromoDto } from './promo.dto';
import { PromoService } from './promo.service';

// Mijoz promokodni /wallet/promo orqali kiritadi
@Controller('admin/promos')
@Roles(UserRole.ADMIN)
export class PromoAdminController {
  constructor(private readonly promoService: PromoService) {}

  @Get()
  findAll(@Query() query: QueryPaginationDto) {
    return this.promoService.findAll(query);
  }

  @Post()
  create(@Body() dto: CreatePromoDto) {
    return this.promoService.create(dto);
  }

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePromoDto) {
    return this.promoService.update(id, dto);
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.promoService.remove(id);
  }
}
