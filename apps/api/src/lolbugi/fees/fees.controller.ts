import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  ParseIntPipe,
  HttpCode,
} from '@nestjs/common';
import { FeesService } from './fees.service';
import { UpsertFeeDto } from './dto/upsert-fee.dto';
import { UpdateFeeDto } from './dto/update-fee.dto';

@Controller('lolbugi/fees')
export class FeesController {
  constructor(private readonly feesService: FeesService) {}

  @Get()
  findAll(
    @Query('year') year?: string,
    @Query('quarter') quarter?: string,
    @Query('memberId') memberId?: string,
  ) {
    return this.feesService.findAll({
      year: year ? parseInt(year, 10) : undefined,
      quarter: quarter ? parseInt(quarter, 10) : undefined,
      memberId: memberId ? parseInt(memberId, 10) : undefined,
    });
  }

  @Get('pivot')
  pivot(@Query('count') count?: string) {
    const n = count ? parseInt(count, 10) : 6;
    return this.feesService.getPivot(Math.min(Math.max(n, 1), 20));
  }

  @Get('by-period')
  byPeriod(
    @Query('year') year?: string,
    @Query('quarter') quarter?: string,
  ) {
    const now = new Date();
    const month = now.getMonth() + 1;
    const defaultYear = month === 12 ? now.getFullYear() + 1 : now.getFullYear();
    const defaultQuarter =
      month === 12 || month <= 2 ? 1 : month <= 5 ? 2 : month <= 8 ? 3 : 4;
    return this.feesService.getByPeriod(
      year ? parseInt(year, 10) : defaultYear,
      quarter ? parseInt(quarter, 10) : defaultQuarter,
    );
  }

  @Post()
  upsert(@Body() dto: UpsertFeeDto) {
    return this.feesService.upsert(dto);
  }

  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateFeeDto,
  ) {
    return this.feesService.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.feesService.remove(id);
  }
}
