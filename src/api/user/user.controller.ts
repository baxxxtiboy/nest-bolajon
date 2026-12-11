import { Body, Controller, Get, Patch } from '@nestjs/common';
import { CurrentUser } from '../../common/decorator';
import type { IPayload } from '../../common/interface';
import { ChangePasswordDto, UpdateMeDto } from './user.dto';
import { UserService } from './user.service';

// Har bir foydalanuvchi o'z profili bilan ishlaydi
@Controller('users/me')
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Get()
  me(@CurrentUser() user: IPayload) {
    return this.userService.me(user.id);
  }

  @Patch()
  update(@CurrentUser() user: IPayload, @Body() dto: UpdateMeDto) {
    return this.userService.updateMe(user.id, dto);
  }

  @Patch('password')
  changePassword(
    @CurrentUser() user: IPayload,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.userService.changePassword(user.id, dto);
  }
}
