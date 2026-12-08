FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY *.csproj ./
COPY Platform/VinaCore.Core/*.csproj ./Platform/VinaCore.Core/
RUN dotnet restore MiniSSO.csproj
COPY . .
RUN dotnet publish MiniSSO.csproj -c Release -o /app/publish -p:UseAppHost=false -p:LangVersion=12.0
FROM mcr.microsoft.com/dotnet/aspnet:8.0
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends libfontconfig1 fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
COPY --from=build /app/publish ./
# Tá»‘i Æ°u cho Render Free (512 MB RAM, inotify limit tháº¥p): Workstation GC + giá»›i háº¡n heap 256 MB
ENV DOTNET_PROCESSOR_COUNT=1 \
    DOTNET_GCServer=0 \
    DOTNET_GCHeapHardLimit=0x10000000 \
    DOTNET_TieredPGO=0 \
    DOTNET_hostBuilder__reloadConfigOnChange=false
EXPOSE 8080
ENTRYPOINT ["dotnet", "MiniSSO.dll"]
