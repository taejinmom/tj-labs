import { Body, Controller, Get, HttpException, HttpStatus, Patch, Post } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';
import { Roles } from '../../auth/roles.decorator';
import { MenuAccess } from '../../auth/menu-access.decorator';
import { DiscordService } from './discord.service';

class TeamMemberDto {
  @IsString() @MaxLength(30) name!: string;
  @IsOptional() @IsString() @MaxLength(10) lane?: string;
}
class TeamPostDto {
  @IsString() @MaxLength(60) title!: string;
  @IsArray() @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => TeamMemberDto) blue!: TeamMemberDto[];
  @IsArray() @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => TeamMemberDto) red!: TeamMemberDto[];
}

class UpdateDiscordConfigDto {
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsOptional() @IsString() @MaxLength(32) channelId?: string;
  @IsOptional() @IsString() @MaxLength(32) opsChannelId?: string;
  @IsOptional() @IsString() @MaxLength(32) welcomeChannelId?: string;
  @IsOptional() @IsBoolean() welcomeEnabled?: boolean;
  @IsOptional() @IsBoolean() applyEnabled?: boolean;
  @IsOptional() @IsBoolean() joinRoleEnabled?: boolean;
}

@Controller('lolbugi/discord')
export class DiscordController {
  constructor(private readonly discord: DiscordService) {}

  /** 화면이 「디스코드로 보내기」 버튼을 보일지 */
  @Get('status')
  status() {
    return { enabled: this.discord.enabled };
  }

  /** SUPER 전용 — 봇 ON/OFF · 채널 ID 조회·변경 */
  @Get('config')
  @Roles('SUPER')
  getConfig() {
    return this.discord.getConfig();
  }

  @Patch('config')
  @Roles('SUPER')
  updateConfig(@Body() dto: UpdateDiscordConfigDto) {
    return this.discord.updateConfig(dto);
  }

  // 팀 짜기·팀장 뽑기 결과를 디스코드로 — 그 메뉴를 볼 수 있으면 보낼 수 있다
  @MenuAccess(['scrim', 'captain'], 'READ')
  @Post('teams')
  async teams(@Body() dto: TeamPostDto) {
    if (!(await this.discord.postTeams(dto))) throw new HttpException('디스코드 봇이 꺼져 있습니다', HttpStatus.SERVICE_UNAVAILABLE);
    return { ok: true };
  }
}
