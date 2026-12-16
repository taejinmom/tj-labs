-- Admin → Member 1:1 매핑: Google 로그인 USER 가 "나는 어떤 운영-회원"인지 고른다
ALTER TABLE "admins" ADD COLUMN "member_id" INTEGER REFERENCES "members"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE UNIQUE INDEX "admins_member_id_key" ON "admins"("member_id");
