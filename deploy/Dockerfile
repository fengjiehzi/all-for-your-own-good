# 官方轻量中继服（docs/08 §1.2 Mode B）：核心 GameCore.dll 直接跑在 Linux .NET 8 上。
# 构建上下文为仓库根（GameCore 以嵌入资源引用 data/）：
#   docker build -f deploy/Dockerfile -t afyg-relay .
# 或直接 docker compose up --build

FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build
WORKDIR /src

# 只拷贝还原所需的最小文件以利用层缓存；locked 模式保证与 packages.lock.json 完全一致
COPY global.json Directory.Build.props Directory.Packages.props ./
COPY data/ data/
COPY src/GameCore/ src/GameCore/
COPY src/GameServer/ src/GameServer/
RUN dotnet restore src/GameServer/GameServer.csproj --locked-mode

# 框架依赖式发布：运行时由 aspnet:8.0 镜像提供
RUN dotnet publish src/GameServer/GameServer.csproj -c Release --no-restore -o /app/publish

FROM mcr.microsoft.com/dotnet/aspnet:8.0
WORKDIR /app
ENV ASPNETCORE_URLS=http://+:8080
EXPOSE 8080
USER app

COPY --from=build /app/publish .
ENTRYPOINT ["dotnet", "AFYG.Server.dll"]
