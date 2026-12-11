import { Body, Controller, Get, Injectable, Module, Patch } from '@nestjs/common';
import { IsIn, IsOptional } from 'class-validator';
import { PrismaService } from '../common/prisma/prisma.service';
import { AdminJwtPayload, CurrentAdmin } from '../auth/current-admin.decorator';

export const PAGE_SIZES = [10, 20, 50, 100] as const;
type Preferences = { pageSize: number };
const DEFAULTS: Preferences = { pageSize: 20 };

class UpdatePreferencesDto {
  @IsOptional() @IsIn(PAGE_SIZES) pageSize?: number;
}

/** 로그인한 본인의 화면 취향. 남의 설정은 볼 수도 바꿀 수도 없다 */
@Injectable()
export class PreferencesService {
  constructor(private readonly prisma: PrismaService) {}

  async get(adminId: number): Promise<Preferences> {
    const row = await this.prisma.admin.findUnique({ where: { id: adminId }, select: { preferences: true } });
    try {
      const saved = JSON.parse(row?.preferences ?? '{}') as Partial<Preferences>;
      return { pageSize: PAGE_SIZES.includes(saved.pageSize as never) ? saved.pageSize! : DEFAULTS.pageSize };
    } catch {
      return { ...DEFAULTS };
    }
  }

  async update(adminId: number, patch: UpdatePreferencesDto): Promise<Preferences> {
    const next = { ...(await this.get(adminId)) };
    if (patch.pageSize !== undefined) next.pageSize = patch.pageSize;
    await this.prisma.admin.update({ where: { id: adminId }, data: { preferences: JSON.stringify(next) } });
    return next;
  }
}

@Controller('me/preferences')
class PreferencesController {
  constructor(private readonly svc: PreferencesService) {}

  @Get()
  get(@CurrentAdmin() admin: AdminJwtPayload) {
    return this.svc.get(admin.sub);
  }

  @Patch()
  update(@CurrentAdmin() admin: AdminJwtPayload, @Body() dto: UpdatePreferencesDto) {
    return this.svc.update(admin.sub, dto);
  }
}

@Module({ controllers: [PreferencesController], providers: [PreferencesService] })
export class PreferencesModule {}
